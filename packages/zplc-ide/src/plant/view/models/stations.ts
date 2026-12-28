/**
 * Stations (plan-vis C6, upgraded for C9 S3-05, S3-06 & S3-07): the stacker crane with its mast and high-bay rack, the layer
 * palletizer (skipping duplicate portals emitted by pick-place/gantry), and the CNC machining centre with its doors.
 *
 * With the rest of the scene (`context.parts`) each of them is a machine: what moves it, what holds it and what connects it (PL-10), and
 * nothing of it floats or passes through anything (PL-11, measured in stations.test.ts). Asked for alone, a model is its body only. The
 * hoist of the lift and the base of the scale are made here for conveyors.ts and sensors.ts, which draw those parts.
 */
import type { PartView, ScenePart, Vec3 } from '../../contracts';
import { machiningCentre, machiningDoor } from './machining';
import {
  fanOnly,
  withoutFan,
  boxedCable,
  cableChain,
  CHAIN_GUIDE,
  diagBrace,
  fromView,
  num,
  shifted,
  sibling,
  steadyCable,
  tidy,
  palletizerColumn,
  palletizerHead,
  palletizerPlate,
  palletizerPusher,
  palletizerRails,
} from './palletizer';
import {
  aboutZ,
  AIM,
  box,
  extrusion,
  FACING,
  gearMotor,
  levellingLeg,
  piece,
  placed,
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
  if (craneView(view, context, '')) return standingMast(view, craneView(view, context, 'rack'));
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

/** The motor of the hoist under the top of the mast, for a carriage at `height` over the floor. */
const hoistMotor = (top: number, height: number): ReturnType<typeof gearMotor> => {
  const { x, motor, sprocket } = STACKER.hoist;
  return gearMotor('hoist', [x, top - 0.045, 0.02 + motor], {
    ...{ aim: '-z', radius: motor, body: 0.12, shaft: 0.014, boxSide: -1 },
    turned: height / sprocket,
  });
};

/**
 * The hoist: a motor on the head of the mast that turns the upper sprocket of an endless chain, whose inner run lifts the carriage. The
 * whole loop is drawn, so it does not change while the carriage travels: the motor and the carriage tell that it moves.
 */
function hoist(floor: number, top: number): Piece[] {
  const { hoist: h, bogie: b } = STACKER;
  const [upper, lower] = [top - 0.045, floor + h.low];
  const gearZ = 0.02 + h.motor;
  const motor = hoistMotor(top, 0);
  const [gx, gy, gz] = motor.gland;
  return [
    ...withoutFan(motor.pieces),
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

/** How high the anchor of the carriage's cable chain goes over the floor, from level 0 to the top level of a mast `height` tall. */
const anchorReach = (height: number): readonly [number, number] => {
  const { anchor } = STACKER.lift;
  // The fork is lowest at level 0, and the core's mast ends 0.5 m over the shelf of the top level.
  return [0.05 + anchor, height - 0.5 + 0.05 + 0.06 + anchor];
};

/** The post outside the first column, and the clip that holds the still end of the cable chain. */
function supplyPost(floor: number, top: number): Piece[] {
  const { supply, rail, truck, mastHead } = STACKER;
  const { bend, thick } = CHAIN_GUIDE;
  const [from, to] = anchorReach(top - floor);
  const postZ = 2 * bend + thick / 2 + supply.post / 2;
  const [low, high] = [floor + rail.height + truck.height, top];
  return [
    piece('chain-post', box([supply.post, tidy(high - low), supply.post], 0), [-supply.x, (high + low) / 2, postZ], 'frame'),
    piece('chain-post-foot', box([0.05, 0.012, 0.05], 0), [-supply.x + 0.015, low + 0.006, postZ - 0.02], 'steel'),
    piece('chain-post-head', box([0.05, 0.02, 0.04], 0), [-supply.x + 0.015, top - mastHead / 2, postZ - 0.01], 'steel'),
    piece(
      'chain-clip',
      box([0.036, 0.03, 0.008], 0),
      [-supply.x, floor + (from + to) / 2 + 0.015, postZ - supply.post / 2 - 0.004],
      'steel',
    ),
  ];
}

/** What of the mast the carriage moves, over the foot of the mast: its cable chain and the fan of the hoist. `height` is the fork's. */
function mastLive(mastHeight: number, height: number): Piece[] {
  const { supply, lift } = STACKER;
  const [from, to] = anchorReach(mastHeight);
  const chain = cableChain('chain-y', -(height + lift.anchor), [-to, -from], -(from + to) / 2);
  return [
    ...placed(placed(chain, [0, 0, 0], aboutZ(-Math.PI / 2)), [-supply.x, 0, CHAIN_GUIDE.bend], AIM['+x']),
    ...fanOnly(hoistMotor(mastHeight, height).pieces),
  ];
}

/** The mast in its scene (PL-10): two columns on bogies and their head, the travel motor, the hoist and the chain of the carriage. */
function standingMast(view: PartView, rackView: PartView | undefined): Piece[] {
  const { rail, truck, mastHead, mastColumnX, bogie: b, power, upright } = STACKER;
  const floor = tidy(-view.pose.p[1]);
  const top = tidy(view.pose.size[1] / 2);
  const [low, high] = [floor + rail.height + truck.height + 0.012, top - mastHead];
  const columnY = (low + high) / 2;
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
    ...hoist(floor, top),
    ...supplyPost(floor, top),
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
    piece('fork-tie', box([2 * (fork.offset - fork.width / 2), half - 0.008, fork.length - 0.02], 0), [0, half / 2 - 0.002, 0], 'fork'),
    // In the colour of the fork: where it is has to be seen from the first view (VIS-016).
    piece('slide', box([2 * fork.offset + 0.04, half - 0.002, slideLength(stroke)], 0.002), [0, -half / 2, -reach / 2], 'fork'),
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

/** Bars of light on the cheeks, lit while the fork is out of the middle: the crane must not travel then (PL-23, VIS-016). */
function forkOut(reach: number): Piece[] {
  const [y0, y1] = STACKER.lift.cheek;
  const role = Math.abs(reach) > 0.01 ? 'lamp' : 'lampOff';
  const bar = (id: string, size: Vec3, x: number, z: number) => piece(`fork-out-${id}`, box(size, 0), [x, (y0 + y1) / 2, z], role);
  return [
    bar('a', [0.006, 0.212, 0.2], -0.232, 0),
    bar('b', [0.006, 0.212, 0.2], 0.232, 0),
    bar('c', [0.068, 0.212, 0.006], -0.194, 0.103),
    bar('d', [0.068, 0.212, 0.006], 0.194, 0.103),
    bar('e', [0.068, 0.212, 0.006], -0.194, -0.103),
  ];
}

/** The beacon that says the same from far, on the head of the mast: over all that travels. `top` is that of the mast. */
const forkBeacon = (reach: number, top: number): Piece =>
  piece('fork-out-beacon', rod(0.045, 0.15, 'y'), [0, tidy(top + 0.075), 0], Math.abs(reach) > 0.01 ? 'lamp' : 'lampOff');

/** The lifting carriage wrapping the twin mast columns, its guide rollers, fork drive, and telescopic forks. */
const carriage: ModelBuilder = (view, context) => {
  const { carriage: car, fork, slide, mastColumnX } = STACKER;
  const mastView = craneView(view, context, 'mast');
  if (mastView) {
    const rackView = craneView(view, context, 'rack');
    const stroke = rackView ? strokeFrom(fromView(mastView, rackView)[2]) : setting(context, 'forkStrokeM');
    const reach = -fromView(view, mastView)[2]; // how far the fork stands from the mast
    const carried = [...carriageFrame(), ...forkDrive(reach), ...loadEye(view.signals.loaded === true), ...forkOut(reach)];
    const height = tidy(view.pose.p[1]);
    return [
      ...telescope(reach, stroke),
      ...shifted(carried, [0, 0, -reach]),
      ...shifted(
        [...mastLive(mastView.pose.size[1], height), forkBeacon(reach, mastView.pose.p[1] + mastView.pose.size[1] / 2)],
        [0, -height, -reach],
      ),
    ];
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
    ...boxedCable(
      'hoist-cable',
      [
        [gx, gy, gz],
        [gx, gy - 0.04, gz],
        [gx + 0.01, floor + 0.05, gz],
        [gx + 0.075, floor + 0.012, gz + 0.03],
      ],
      0.005,
      floor,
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
    ...boxedCable(
      'junction-cable',
      [
        [x - 0.155, boxY, z - 0.045],
        [x - 0.19, boxY - 0.004, z - 0.045],
        [x - 0.2, (boxY + floor) / 2, z - 0.05],
        [x - 0.24, floor + 0.012, z - 0.09],
      ],
      0.004,
      floor,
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
