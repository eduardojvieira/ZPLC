/**
 * Flow control, sources and sinks (plan-vis C2): the emitter, and the stop blade, pusher, diverter arm, aligner, chute and remover
 * the catalogue step adds here.
 */
import type { PartView, Vec3 } from '../../contracts';
import { catalogue } from '../../core/catalogue';
import type { Role } from '../look';
import { footprintsOf } from '../rehearsal';
import { BELT } from './conveyors';
import { diverterWorks, pusherWorks, stopWorks } from './pneumatics';
import {
  aboutZ,
  box,
  cable,
  conjugate,
  FACING,
  isClear,
  LEVELLING_FOOT,
  levellingLeg,
  MIN_STAND,
  piece,
  rod,
  rotate,
  slotted,
  pieceExtent,
  tagPlate,
  tagSize,
  type BinPlace,
  type Gate,
  type ModelContext,
  type ModelFamily,
  type Piece,
  type Zone,
} from './shared';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

// ---------------------------------------------------------------------------------------------------------------------
// Emitter: the zone where items appear, marked by four flat corner marks on the surface they appear on. It stands for whatever feeds the
// line, so it is no machine; on a belt, a light frame carries the lamp that throws the marks
// ---------------------------------------------------------------------------------------------------------------------

export const EMITTER = { size: 0.3, mark: 0.07, bar: 0.012, thickness: 0.002 } as const;

/** The frame over a belt that carries the lamp of an emitter: how far upstream it stands, how high, and its profile. */
const GATE = { back: 0.245, height: 0.56, section: 0.03 } as const;

/**
 * Where a part that lies on a belt has the belt's rails: the width of the band and the height of the rails over the part, in the part's
 * frame; null when it lies on no belt, or across one, or the frame would stand past the belt's end or in the way of something.
 */
export function gateRails(view: PartView, parts: readonly PartView[]): Gate | null {
  for (const belt of parts) {
    if (belt.part !== 'belt') continue;
    const [length, thickness, width] = belt.pose.size;
    const back = conjugate(belt.pose.q);
    const at = rotate(back, [0, 1, 2].map((i) => view.pose.p[i]! - belt.pose.p[i]!) as unknown as Vec3);
    const along = rotate(back, rotate(view.pose.q, [1, 0, 0]));
    if (Math.abs(at[1] - thickness / 2) > 0.02 || Math.abs(at[2]) > 0.02 || Math.abs(along[0]) < 0.99) continue;
    if (Math.abs(at[0] - Math.sign(along[0]) * GATE.back) > length / 2 - BELT.drum) return null;
    const face = width / 2 + BELT.rail.width;
    const clear = isClear(
      view,
      parts.filter((p) => p.id !== belt.id),
      [-GATE.back - 0.06, 0.02, -face - 0.03],
      [-GATE.back + 0.06, GATE.height + 0.05, face + 0.03],
    );
    return clear ? { width, rail: thickness / 2 - at[1] + BELT.rail.lip } : null;
  }
  return null;
}

/** The gate: two posts on the rails, a bar between them, and a lamp that throws the corner marks on the band; the name on the bar. */
function emitterGate(view: PartView, { width, rail }: Gate): Piece[] {
  const { back, height, section } = GATE;
  const z = width / 2 + BELT.rail.width / 2;
  const pieces: Piece[] = [];
  for (const side of [-1, 1] as const) {
    pieces.push(
      piece(`gate-foot-${side}`, box([0.09, 0.006, section], 0.001), [-back, rail + 0.003, side * z], 'steel'),
      piece(
        `gate-post-${side}`,
        slotted(section, section, height - rail - 0.006, 'y'),
        [-back, (height + rail + 0.006) / 2, side * z],
        'frame',
      ),
      ...[-0.033, 0.033].map((dx, k) =>
        piece(`gate-bolt-${side}-${k}`, rod(0.006, 0.006, 'y'), [-back + dx, rail + 0.009, side * z], 'steel'),
      ),
    );
  }
  const tilt = -Math.atan2(height - 0.03, back);
  const lampAt: Vec3 = [-back + 0.03, height - 0.036, 0];
  const lamp = { ...piece('gate-lamp', box([0.07, 0.036, 0.05], 0.005), lampAt, 'housing'), q: aboutZ(tilt) };
  const out = rotate(lamp.q, [0.036, 0, 0]);
  pieces.push(
    piece('gate-bar', slotted(section, section, 2 * z + section, 'z'), [-back, height + section / 2, 0], 'frame'),
    piece('gate-hanger', box([0.02, 0.03, 0.03], 0.001), [-back + 0.004, height - 0.012, 0], 'steel'),
    lamp,
    { ...piece('gate-lens', rod(0.013, 0.003, 'x'), [lampAt[0] + out[0], lampAt[1] + out[1], 0], 'zone'), q: aboutZ(tilt) },
    cable(
      'gate-cable',
      [
        [-back + 0.012, height - 0.004, 0.02],
        [-back + 0.02, height - 0.03, 0.06],
        [-back + 0.018, height - 0.012, z * 0.6],
        [-back + 0.018, height - 0.05, z - 0.004],
        [-back + 0.018, rail + 0.12, z - 0.002],
        [-back + 0.018, rail + 0.03, z],
      ],
      0.0032,
    ),
    ...tagPlate('up', view.name, [-back - section / 2, height + section / 2, 0], FACING.left),
    ...tagPlate('down', view.name, [-back + section / 2, height + section / 2 + 0.008, 0], FACING.right),
  );
  return pieces;
}

/** How high over a band an emitter may be to be the one that feeds it. */
const DROP = 0.3;

/**
 * What goods can appear on, and how far something stands out of its top there: the edges of the keys that turn in rollers and in chains,
 * the arrow of a turntable, the joints of the band of a lift. The marks lie over that.
 */
const CARRIES: Readonly<Record<string, number>> = { belt: 0, roller: 0.0025, 'chain-transfer': 0.0025, turntable: 0.0045, lift: 0.001 };

/** The conveyor an emitter puts its items on, and what of its band, or of its rollers, is flat there; null when there is none under it. */
export function zoneOf(view: PartView, parts: readonly PartView[]): { belt: PartView; zone: Omit<Zone, 'plates'> } | null {
  for (const belt of parts) {
    const over = CARRIES[belt.part];
    if (over === undefined) continue;
    const [length, thickness, width] = belt.pose.size;
    const at = rotate(conjugate(belt.pose.q), [0, 1, 2].map((i) => view.pose.p[i]! - belt.pose.p[i]!) as unknown as Vec3);
    const down = at[1] - thickness / 2;
    if (Math.abs(at[0]) > length / 2 || Math.abs(at[2]) > width / 2 || down < -0.02 || down > DROP) continue;
    const back = conjugate(view.pose.q);
    const [x, , z] = rotate(back, [0, 1, 2].map((i) => belt.pose.p[i]! - view.pose.p[i]!) as unknown as Vec3);
    const flat = rotate(back, rotate(belt.pose.q, [length / 2 - BELT.drum, 0, width / 2]));
    const [hx, hz] = [Math.abs(flat[0]), Math.abs(flat[2])];
    return { belt, zone: { min: [x - hx, z - hz], max: [x + hx, z + hz], down: down - over } };
  }
  return null;
}

function emitterModel(view: PartView, context: ModelContext): Piece[] {
  const { size, mark, bar, thickness } = EMITTER;
  const { zone } = context;
  // Just above the surface, so the band does not cover it.
  const y = 0.001 + thickness / 2 - (zone?.down ?? 0);
  /** The corner on one side: half the size off, or as far as the band goes, where a mark would hang in the air. */
  const corner = (sign: 1 | -1, axis: 0 | 1): number => {
    const far = zone ? sign * (sign > 0 ? zone.max : zone.min)[axis] : size;
    return sign * Math.max(2 * bar, Math.min(size / 2, far));
  };
  const pieces: Piece[] = [];
  for (const [i, sx, sz] of [
    [0, -1, -1],
    [1, 1, -1],
    [2, -1, 1],
    [3, 1, 1],
  ] as const) {
    const [x, z] = [corner(sx, 0), corner(sz, 1)];
    const [long, deep] = [Math.min(mark, Math.abs(x)), Math.min(mark, Math.abs(z)) - bar];
    pieces.push(
      piece(`corner-${i}-x`, box([long, thickness, bar], 0), [x - (sx * long) / 2, y, z - (sz * bar) / 2], 'zone'),
      piece(`corner-${i}-z`, box([bar, thickness, deep], 0), [x - (sx * bar) / 2, y, z - sz * (bar + deep / 2)], 'zone'),
    );
  }
  // A pallet is wider than the gate and is set down from above.
  if (context.gate && context.scenePart?.config.kind !== 'pallet') pieces.push(...emitterGate(view, context.gate));
  return zone ? [...pieces, ...zone.plates] : pieces;
}

// ---------------------------------------------------------------------------------------------------------------------
// The three devices below move their pose with the state (the blade rises, the pusher plate runs, the arm swings), so a model is drawn
// in the moving frame: what stands still in the world (cylinder, stand, column) is offset back by the travel.
// ---------------------------------------------------------------------------------------------------------------------

// ---------------------------------------------------------------------------------------------------------------------
// Stop blade: a steel blade that rises through the slot between the belt rails, on a pneumatic cylinder under the frame that a
// slotted-profile bracket holds. Raised or lowered is the height of the blade (the rod shows it too), never a colour
// ---------------------------------------------------------------------------------------------------------------------

/** The plant core's blade: it sinks `sink` under the belt surface when retracted and travels in `travelMs`. */
export const BLADE = { sink: 0.02, travelMs: 400, cylinder: { radius: 0.035, length: 0.22 }, rod: 0.012, section: 0.03 } as const;

function stopBladeModel(view: PartView, context: ModelContext): Piece[] {
  if (context.parts) return stopWorks(view, context.way);
  const { sink, travelMs, cylinder, rod: rodRadius, section } = BLADE;
  const [thickness, height, width] = view.pose.size;
  const f = clamp01(num(view.state.travelMs, 0) / travelMs);
  const surface = (1 - f) * (height + sink) - height / 2; // the belt surface in the blade's frame
  const floor = -view.pose.p[1];
  const bodyTop = surface - height - sink; // where the blade's bottom is when retracted: the cylinder stands still there
  const cylTop = Math.max(floor + 0.02, Math.min(-height / 2, Math.max(bodyTop, floor + 0.06)));
  const length = Math.min(cylinder.length, Math.max(0.015, cylTop - floor - 0.005));
  const rodBottom = Math.max(floor + 0.005, Math.min(cylTop - 0.01, bodyTop - 0.05)); // the rod runs up into the cylinder
  const rodTop = -height / 2;
  const bracketY = Math.max(floor + section / 2, cylTop - Math.min(0.04, length * 0.7));
  const pieces: Piece[] = [
    piece('blade', box([thickness, height, width], 0.004), [0, 0, 0], 'steel'),
    piece('rod', rod(rodRadius, Math.max(0.01, rodTop - rodBottom), 'y'), [0, (rodTop + rodBottom) / 2, 0], 'steel'),
    piece('cylinder', rod(cylinder.radius, length, 'y'), [0, cylTop - length / 2, 0], 'housing'),
    piece('bracket', slotted(section, section, width + 2 * section, 'z'), [0, bracketY, 0], 'frame'),
  ];
  // Two posts hold the bracket up to the underside of the belt frame (the foot of a rail is about 0.12 under the surface).
  const postTop = surface - 0.12;
  if (postTop - bracketY > MIN_STAND)
    for (const [side, z] of [
      ['a', -(width / 2 + section / 2)],
      ['b', width / 2 + section / 2],
    ] as const)
      pieces.push(
        piece(`bracket-post-${side}`, slotted(section, section, postTop - bracketY, 'y'), [0, (postTop + bracketY) / 2, z], 'frame'),
      );
  return pieces;
}

// ---------------------------------------------------------------------------------------------------------------------
// Pusher: a pneumatic cylinder on a slotted-profile stand beside the belt, a steel rod and a painted plate at its end. The plate
// moves by the stroke; its pose carries it, so the cylinder and the stand are drawn back by the travel
// ---------------------------------------------------------------------------------------------------------------------

/** `stroke` is the last resort of strokeM: the view carries the fraction of the stroke, not the stroke (see `strokeOf`). */
export const PUSHER = { stroke: 0.6, cylinder: { radius: 0.04, length: 0.35 }, rod: 0.012, gap: 0.05, leg: 0.04, rail: 0.04 } as const;

/**
 * The stroke of a pusher: its scene part's strokeM, else what the way it has gone from its place at rest says, else the default the
 * catalogue declares, else `PUSHER.stroke`.
 */
function strokeOf(view: PartView, context: ModelContext): number {
  const set = context.scenePart?.config.strokeM;
  if (typeof set === 'number' && set > 0) return set;
  const [f, rest] = [num(view.state.fraction, 0), context.parts?.find(({ id }) => id === view.id)];
  if (f > 0 && rest) return Math.hypot(...view.pose.p.map((v, i) => v - rest.pose.p[i]!)) / f;
  const field = catalogue.get('pusher')?.config.strokeM;
  // ponytail: a view without a scene part (the scene bounds) draws the default stroke; pass the scene to `snapshotBounds` if that matters.
  return field?.default !== undefined && typeof field.default === 'number' ? field.default : PUSHER.stroke;
}

function pusherModel(view: PartView, context: ModelContext): Piece[] {
  const stroke = strokeOf(view, context);
  if (context.parts) return pusherWorks(view, stroke, context.way);
  const { cylinder, rod: rodRadius, gap, leg, rail } = PUSHER;
  const [width, height, thickness] = view.pose.size;
  const travel = clamp01(num(view.state.fraction, 0)) * stroke;
  const floor = -view.pose.p[1];
  const front = -travel - thickness / 2 - gap; // the cylinder's front face; the rod shows `gap` of it when retracted
  const middle = front - cylinder.length / 2;
  const rodBack = front - 0.04;
  const rodFront = -thickness / 2;
  const railTop = -cylinder.radius;
  const pieces: Piece[] = [
    piece('plate', box([width, height, thickness], 0.004), [0, 0, 0], 'painted'),
    piece('rod', rod(rodRadius, rodFront - rodBack, 'z'), [0, 0, (rodFront + rodBack) / 2], 'steel'),
    piece('cylinder', rod(cylinder.radius, cylinder.length, 'z'), [0, 0, middle], 'housing'),
  ];
  if (railTop - floor > MIN_STAND + rail) {
    pieces.push(piece('stand-rail', slotted(rail, rail, cylinder.length * 0.8, 'z'), [0, railTop - rail / 2, middle], 'frame'));
    for (const [side, z] of [
      ['a', middle - cylinder.length * 0.3],
      ['b', middle + cylinder.length * 0.3],
    ] as const)
      pieces.push(...levellingLeg(side, 0, z, railTop - rail, floor, leg));
  }
  return pieces;
}

// ---------------------------------------------------------------------------------------------------------------------
// Diverter arm: a painted arm with a rubber edge on its guiding face, on a vertical steel shaft at its end under a motor housing.
// The pose turns the arm about that end, so the shaft, the housing and the column under it are round: they look the same at any angle
// ---------------------------------------------------------------------------------------------------------------------

export const ARM = { length: 0.8, edge: 0.012, hub: 0.05, motor: { radius: 0.06, length: 0.12 }, shaft: 0.02, foot: 0.08 } as const;

function diverterArmModel(view: PartView, context: ModelContext): Piece[] {
  if (context.parts) return diverterWorks(view, context);
  const { edge, hub, motor, shaft, foot } = ARM;
  const [length, height, thickness] = view.pose.size;
  const pivot = -length / 2;
  const floor = -view.pose.p[1];
  const motorY = height / 2 + 0.06 + motor.length / 2;
  const pieces: Piece[] = [
    piece('arm', box([length, height, thickness - edge], 0.004), [0, 0, -edge / 2], 'painted'),
    piece('edge', box([length, height, edge], 0.002), [0, 0, (thickness - edge) / 2], 'rubber'),
    piece('shaft', rod(shaft, motorY - -height / 2, 'y'), [pivot, (motorY - height / 2) / 2, 0], 'steel'),
    piece('motor', rod(motor.radius, motor.length, 'y'), [pivot, motorY, 0], 'housing'),
  ];
  const column = -height / 2 - floor;
  if (column > MIN_STAND) {
    pieces.push(piece('column', rod(hub, column - 0.012, 'y'), [pivot, floor + 0.012 + (column - 0.012) / 2, 0], 'housing'));
    pieces.push(piece('foot', rod(foot, 0.012, 'y'), [pivot, floor + 0.006, 0], 'rubber'));
  }
  return pieces;
}

// ---------------------------------------------------------------------------------------------------------------------
// Aligner: two slotted-profile guide rails over the belt with a rubber strip on their inner faces, on short brackets from the belt
// sides. The core publishes the gap between the guides, and the rails follow it; the brackets stand still
// ---------------------------------------------------------------------------------------------------------------------

/**
 * The plant core's guide is 0.05 thick and 0.15 high: a `strip` of rubber on the inner face, a rail of the rest, brackets and guide rods.
 */
export const ALIGNER = { thickness: 0.05, strip: 0.012, bracket: 0.03, bracketLength: 0.1, rodRadius: 0.01 } as const;

function alignerModel(view: PartView, context: ModelContext): Piece[] {
  const { thickness, strip, bracket, bracketLength, rodRadius } = ALIGNER;
  const [length, height, span] = view.pose.size;
  const width = span - 2 * thickness; // the belt width the guides sit on: open, their inner faces are this far apart
  const gap = Math.min(width, Math.max(0, num(view.state.gapM, width)));
  const railHeight = height - bracket; // the brackets take the lowest part of the guide's height
  const railY = bracket / 2;
  const railZ = gap / 2 + strip + (thickness - strip) / 2;
  const rodOut = width / 2 + bracketLength / 2 - 0.005;
  const rodIn = Math.min(rodOut - 0.01, railZ);
  const rodLength = rodOut - rodIn;
  const rodZ = (rodIn + rodOut) / 2;
  const rodY = -height / 2 + bracket; // straddles the fixed bracket top and the moving rail underside
  const pieces: Piece[] = [];
  for (const [side, sign] of [
    ['a', 1],
    ['b', -1],
  ] as const) {
    pieces.push(
      piece(`rail-${side}`, slotted(thickness - strip, railHeight, length, 'x'), [0, railY, sign * railZ], 'frame'),
      piece(`strip-${side}`, box([length - 0.02, railHeight * 0.7, strip], 0.002), [0, railY, sign * (gap / 2 + strip / 2)], 'rubber'),
    );
    for (const [end, x] of [
      ['0', -(length / 2 - bracket)],
      ['1', length / 2 - bracket],
    ] as const)
      pieces.push(
        piece(
          `bracket-${side}-${end}`,
          slotted(bracket, bracket, bracketLength, 'z'),
          [x, -height / 2 + bracket / 2, sign * (width / 2)],
          'frame',
        ),
        piece(`rod-${side}-${end}`, rod(rodRadius, rodLength, 'z'), [x, rodY, sign * rodZ], 'steel'),
      );
    if (!context.parts) continue;
    // What holds the brackets (PL-11): a beam along each side of the belt, on two legs beside its frame.
    const [z, y] = [sign * (width / 2 + bracketLength / 2 + bracket / 2), -height / 2 + bracket / 2];
    const floor = -view.pose.p[1];
    pieces.push(piece(`stand-${side}`, slotted(bracket, bracket, length, 'x'), [0, y, z], 'frame'));
    if (y - bracket / 2 - floor > MIN_STAND)
      for (const [end, x] of [
        ['0', -(length / 2 - bracket / 2)],
        ['1', length / 2 - bracket / 2],
      ] as const)
        pieces.push(...levellingLeg(`${side}-${end}`, x, z, y - bracket / 2, floor, bracket));
    const facing = sign > 0 ? FACING.front : FACING.back;
    pieces.push(...tagPlate(sign > 0 ? 'front' : 'back', view.name, [0, y, z + (sign * bracket) / 2], facing, length * 0.5));
  }
  return pieces;
}

// ---------------------------------------------------------------------------------------------------------------------
// Chute: an inclined steel slide with two low side walls, on a slotted-profile stand with levelling feet. The pose tilts the part, so the
// slide is flat in its frame and the stand is turned back by the pose's conjugate, so its legs stand vertical in the world
// ---------------------------------------------------------------------------------------------------------------------

export const CHUTE = { wall: 0.05, wallThickness: 0.012, rail: 0.04, leg: 0.04 } as const;

function chuteModel(view: PartView): Piece[] {
  const { wall, wallThickness, rail, leg } = CHUTE;
  const [length, thickness, width] = view.pose.size;
  const pieces: Piece[] = [
    piece('slide', box([length, thickness, width], 0.003), [0, 0, 0], 'steel'),
    ...(['a', 'b'] as const).map((side, i) =>
      piece(
        `wall-${side}`,
        box([length, wall, wallThickness], 0.002),
        [0, thickness / 2 + wall / 2, (i ? -1 : 1) * (width / 2 - wallThickness / 2)],
        'steel',
      ),
    ),
  ];
  const railY = -thickness / 2 - rail / 2;
  const q = view.pose.q;
  const back = [-q[0], -q[1], -q[2], q[3]] as const; // the conjugate: world to part
  const turned = Math.abs(q[3]) < 1 - 1e-12;
  for (const [end, x] of [
    ['0', -length * 0.35],
    ['1', length * 0.35],
  ] as const) {
    pieces.push(piece(`stand-rail-${end}`, slotted(rail, rail, width - 2 * leg, 'z'), [x, railY, 0], 'frame'));
    for (const [side, z] of [
      ['a', width / 2 - leg],
      ['b', -(width / 2 - leg)],
    ] as const) {
      // Each leg runs vertically in the world from the rail's underside to the floor, y = 0 in the world.
      const [wx, wy, wz] = rotate(q, [x, railY - rail / 2, z]);
      const floor = -view.pose.p[1];
      if (wy - floor > MIN_STAND)
        for (const p of levellingLeg(`${end}${side}`, wx, wz, wy, floor, leg))
          pieces.push(turned ? { ...p, at: rotate(back, p.at), q: back } : p);
    }
  }
  return pieces;
}

// ---------------------------------------------------------------------------------------------------------------------
// Remover: an open-top framed collection hopper of the part's declared size, slotted uprights & perimeter rails,
// recessed ribbed painted walls, upper & lower steel hopper collar rims, housing floor, and levelling legs to the floor
// ---------------------------------------------------------------------------------------------------------------------

export const REMOVER = {
  post: 0.04,
  rail: 0.03,
  wall: 0.016,
  rimHeight: 0.026,
  rimWidth: 0.045,
  collarHeight: 0.04,
  footRise: 0.05,
  /** How far a rib stands out of its wall. */
  rib: 0.004,
} as const;

function perimeter(
  prefix: string,
  y: number,
  h: number,
  thickness: number,
  xSpan: number,
  zSpan: number,
  xDist: number,
  zDist: number,
  role: Role,
): Piece[] {
  return [
    piece(`${prefix}-n`, box([xSpan, h, thickness], 0.002), [0, y, -zDist], role),
    piece(`${prefix}-s`, box([xSpan, h, thickness], 0.002), [0, y, zDist], role),
    piece(`${prefix}-w`, box([thickness, h, zSpan], 0.002), [-xDist, y, 0], role),
    piece(`${prefix}-e`, box([thickness, h, zSpan], 0.002), [xDist, y, 0], role),
  ];
}

/**
 * Round a bin (PL-11): how far its frame stays from a conveyor; how much of it has to be left past the end of the one that feeds it for it
 * to stand there; how far off that end it may be; the most that a conveyor along its side takes from it; and the room over the band for the
 * goods; and how far an arm or a pusher sends them.
 */
const BIN = { clear: 0.02, left: 0.35, off: 0.3, least: 0.1, goods: 0.42, sent: 1 } as const;

/** What something takes of the floor, in the frame of a bin. */
type Floor = Pick<BinPlace, 'min' | 'max'>;

/** Whether an arm or a pusher stands so near a conveyor that it can send goods across it, and on it, askew. */
function isSentTo(conveyor: PartView['pose'], parts: readonly PartView[]): boolean {
  return parts.some(({ part, pose }) => {
    if (part !== 'pusher' && part !== 'diverter-arm') return false;
    const back = conjugate(pose.q);
    const [x, , z] = rotate(back, [0, 1, 2].map((i) => conveyor.p[i]! - pose.p[i]!) as unknown as Vec3);
    const [hx, , hz] = rotate(back, rotate(conveyor.q, [conveyor.size[0] / 2, 0, conveyor.size[2] / 2])).map(Math.abs) as [
      number,
      number,
      number,
    ];
    return Math.abs(x) < hx + pose.size[0] / 2 && Math.abs(z) < hz + BIN.sent;
  });
}

/**
 * A bin past the end of its conveyor, with room for the goods of its scene as they come. One is taken when its middle is in the volume, so
 * half of it goes in; and an arm or a pusher sends it in turned, at the edge of the band, unless it is too long to turn between the rails.
 * A bin too narrow for that, and any that is `sent` its goods so, is as wide as one round the end of the conveyor, whose half width with
 * its
 * rails is `frame`: as far as another conveyor leaves it, and past another bin that stands beside its mouth.
 */
function roomFor(
  goods: ReadonlyArray<readonly [length: number, width: number]>,
  place: Floor,
  side: BinPlace['mouth']['side'],
  [w, , d]: Vec3,
  frame: number,
  beside: readonly Floor[],
  bins: readonly Floor[],
  sent: boolean,
): Floor {
  const [i, j] = side === 'w' || side === 'e' ? ([0, 1] as const) : ([1, 0] as const);
  const first = side === 'w' || side === 'n';
  /** From where to where it goes, the way that the goods go. */
  const along = ({ min, max }: Floor): [number, number] => (first ? [min[i], max[i]] : [-max[i], -min[i]]);
  const post = LEVELLING_FOOT.pad + REMOVER.post / 2;
  const wall = post + 0.01;
  let [long, wide] = [0, 0];
  for (const [a, b] of goods) {
    const turned = Math.hypot(a, b) / 2;
    long = Math.max(long, turned > frame ? a / 2 : turned);
    wide = Math.max(wide, turned > frame ? b / 2 : turned);
  }
  let [from, till] = along(place);
  till = Math.max(till, long + wall - [w, d][i]! / 2);
  const reach = [-place.min[j], place.max[j]] as [number, number];
  if (wide > 0 && (sent || wide + wall > [w, d][j]! / 2))
    for (const k of [0, 1] as const) {
      const inner = ({ min, max }: Floor): number => (k === 0 ? -max[j] : min[j]);
      const near = (other: Floor): boolean => along(other)[0] < till && along(other)[1] > from && inner(other) > 0;
      const out = Math.min(frame + BIN.clear + post, ...beside.filter(near).map(inner));
      const past = Math.max(from, ...bins.filter((other) => near(other) && inner(other) < out).map((other) => along(other)[1] + 0.01));
      if (out > reach[k] && till - past > BIN.least + 2 * wall) [from, reach[k]] = [past, out];
    }
  const [lo, hi] = first ? [from, till] : [-till, -from];
  return i === 0 ? { min: [lo, -reach[0]], max: [hi, reach[1]] } : { min: [-reach[0], lo], max: [reach[1], hi] };
}

/**
 * Where a bin stands. The plant takes an item away in a volume that reaches over the end of the conveyor that feeds it: a closed box of
 * that size has its legs in the band, and the goods come in through its wall. So a bin is open where they come in, and it stands past the
 * end of the conveyor when enough of its length is left there, or else round that end; or, `perched`, on the rails of that end, where it
 * is no wider than the conveyor. Null when no conveyor feeds it.
 */
export function binPlace(view: PartView, parts: readonly PartView[], perched = false): BinPlace | null {
  const [w, h, d] = view.pose.size;
  const min: [number, number] = [-w / 2, -d / 2];
  const max: [number, number] = [w / 2, d / 2];
  const back = conjugate(view.pose.q);
  let mouth: BinPlace['mouth'] | undefined;
  let frame = 0;
  let sent = false;
  const beside: Floor[] = [];
  for (const { part, pose } of parts) {
    if (part !== 'belt' && part !== 'roller') continue;
    const [x, y, z] = rotate(back, [0, 1, 2].map((i) => pose.p[i]! - view.pose.p[i]!) as unknown as Vec3);
    const along = rotate(back, rotate(pose.q, [1, 0, 0]));
    const i = Math.abs(along[0]) > 0.99 ? 0 : 1; // the way the conveyor runs: along x, or along z
    if (i === 1 && Math.abs(along[2]) < 0.99) continue;
    const j = i === 0 ? 1 : 0;
    const [length, thickness, width] = pose.size;
    const middle = [x, z] as const;
    const across = width / 2 + BELT.rail.width;
    const top = y + thickness / 2;
    const under = top + BELT.rail.lip - BELT.rail.height;
    if (under > h / 2 || top < -h / 2 - 0.2) continue;
    const from = middle[i]! < 0 ? 1 : -1; // the way to the bin
    const end = middle[i]! + (from * length) / 2;
    const [reach, long] = [from > 0 ? end - min[i]! : max[i]! - end, max[i]! - min[i]!];
    if (Math.abs(middle[j]!) > 0.1 || reach < -BIN.off || reach > long + BIN.least) {
      const half = i === 0 ? ([length / 2, across] as const) : ([across, length / 2] as const);
      beside.push({ min: [x - half[0], z - half[1]], max: [x + half[0], z + half[1]] });
      continue;
    }
    const over = reach > 0 && long - reach < BIN.left;
    mouth = { side: i === 0 ? (from > 0 ? 'w' : 'e') : from > 0 ? 'n' : 's', top, under, over, perched: over && perched };
    frame = across;
    sent = isSentTo(pose, parts);
    if (reach <= 0) continue;
    if (!mouth.over) {
      if (from > 0) min[i] = end + 0.01;
      else max[i] = end - 0.01;
    } else {
      const { pad } = LEVELLING_FOOT;
      const half = perched ? across - BELT.rail.width / 2 + pad : across + BIN.clear + REMOVER.post / 2 + pad;
      const past = pad + 0.01 + (perched ? REMOVER.post / 2 : 0);
      min[j] = Math.min(min[j]!, middle[j]! - half);
      max[j] = Math.max(max[j]!, middle[j]! + half);
      if (from > 0) max[i] = Math.max(max[i]!, end + past);
      else min[i] = Math.min(min[i]!, end - past);
    }
  }
  if (!mouth) return null;
  if (!mouth.over) {
    const bins = parts.flatMap((other): Floor[] => {
      if (other.part !== 'remover' || other.id === view.id || Math.abs(other.pose.p[1] - view.pose.p[1]) > (other.pose.size[1] + h) / 2)
        return [];
      const [x, , z] = rotate(back, [0, 1, 2].map((i) => other.pose.p[i]! - view.pose.p[i]!) as unknown as Vec3);
      const [rx, , rz] = rotate(back, rotate(other.pose.q, [other.pose.size[0] / 2, 0, other.pose.size[2] / 2])).map(Math.abs) as [
        number,
        number,
        number,
      ];
      return [{ min: [x - rx, z - rz], max: [x + rx, z + rz] }];
    });
    const room = roomFor(footprintsOf(parts), { min, max }, mouth.side, view.pose.size, frame, beside, bins, sent);
    [min[0], min[1], max[0], max[1]] = [...room.min, ...room.max];
  }
  // Another conveyor that runs along its side: it is that much narrower.
  for (const other of beside) {
    const bites = [max[0] - other.min[0], other.max[0] - min[0], max[1] - other.min[1], other.max[1] - min[1]] as const;
    const bite = Math.min(...bites);
    if (bite <= 0 || bite > BIN.least) continue;
    const side = bites.indexOf(bite);
    const k = side < 2 ? 0 : 1;
    if (side % 2 === 0) max[k] -= bite + 0.01;
    else min[k] += bite + 0.01;
  }
  return { min, max, mouth };
}

function removerModel(view: PartView, context: ModelContext): Piece[] {
  if (!context.parts) return binBox(view, view.pose.size);
  const { min, max, mouth } = context.bin ?? { min: [0, 0], max: [0, 0], mouth: undefined };
  const size: Vec3 = mouth ? [max[0] - min[0], view.pose.size[1], max[1] - min[1]] : view.pose.size;
  const pieces = binBox(view, size, mouth);
  // Its name on every wall, over the ribs, high enough to be seen over the frame of a conveyor.
  const [wallX, wallZ] = ['wall-s', 'wall-e'].map((slot) => pieces.find((p) => p.slot === slot)!) as [Piece, Piece];
  const [half, high] = [pieceExtent(wallX), pieceExtent(wallX)[1]];
  const [sideHalf, out] = [pieceExtent(wallZ), REMOVER.rib + 0.001];
  const y = wallX.at[1] + high - tagSize(view.name, 2 * half[0] * 0.85).height / 2 - 0.02;
  pieces.push(
    ...tagPlate('back', view.name, [0, y, -(wallX.at[2] + half[2] + out)], FACING.back, 2 * half[0] * 0.85),
    ...tagPlate('front', view.name, [0, y, wallX.at[2] + half[2] + out], FACING.front, 2 * half[0] * 0.85),
    ...tagPlate('left', view.name, [-(wallZ.at[0] + sideHalf[0] + out), y, 0], FACING.left, 2 * sideHalf[2] * 0.85),
    ...tagPlate('right', view.name, [wallZ.at[0] + sideHalf[0] + out, y, 0], FACING.right, 2 * sideHalf[2] * 0.85),
  );
  if (!mouth) return pieces;
  // Open where the goods come in: on that side there is only what is under the frame of the conveyor, or higher than the goods on it.
  const plate = { n: 'back', s: 'front', w: 'left', e: 'right' }[mouth.side];
  const [cx, cz] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2];
  return (mouth.perched ? onRails(pieces, mouth) : pieces)
    .filter((p) => {
      if (p.slot.startsWith(`tag-${plate}`) || (mouth.over && (p.slot === 'floor' || p.slot === `rail-bot-${mouth.side}`))) return false;
      if (!new RegExp(`^(wall|collar|rib|rim|rail-top|rail-bot)-${mouth.side}(-|$)`).test(p.slot)) return true;
      const tall = pieceExtent(p)[1];
      return p.at[1] + tall <= mouth.under || p.at[1] - tall >= mouth.top + BIN.goods;
    })
    .map((p) => ({ ...p, at: [p.at[0] + cx, p.at[1], p.at[2] + cz] }));
}

/** A bin whose two sides, and the posts where the goods come in, stand on the rails of the conveyor and not on the floor. */
function onRails(pieces: readonly Piece[], { side, top }: BinPlace['mouth']): Piece[] {
  const rail = top + BELT.rail.lip;
  const sides = side === 'w' || side === 'e' ? '[ns]' : '[we]';
  const posts = { w: '[02]', e: '[13]', n: '[01]', s: '[23]' }[side];
  const gone = new RegExp(`^((collar|rail-bot|brace)-${sides}|(leg|stem|foot)-${posts})$`);
  const cut = new RegExp(`^((wall|rib)-${sides}(-\\d)?|post-${posts})$`);
  return pieces.flatMap((p) => {
    if (gone.test(p.slot)) return [];
    if (!cut.test(p.slot)) return [p];
    const isPost = p.slot.startsWith('post');
    const foot = rail + (isPost ? 0.006 : 0.004);
    const head = p.at[1] + pieceExtent(p)[1];
    const at: Vec3 = [p.at[0], (head + foot) / 2, p.at[2]];
    if (isPost) {
      const plate = box([0.07, 0.006, BELT.rail.width], 0.001);
      return [
        { ...p, at, shape: slotted(REMOVER.post, REMOVER.post, head - foot, 'y') },
        piece(`post-foot-${p.slot.at(-1)}`, plate, [p.at[0], rail + 0.003, p.at[2]], 'steel', true, sides === '[ns]' ? 0 : Math.PI / 2),
      ];
    }
    return p.shape.kind === 'box' ? [{ ...p, at, shape: { ...p.shape, size: [p.shape.size[0], head - foot, p.shape.size[2]] } }] : [p];
  });
}

/** The bin itself, `size` round its middle; with a `mouth` its floor lies under the frame of the conveyor there. */
function binBox(view: PartView, size: Vec3, mouth?: BinPlace['mouth']): Piece[] {
  const [width, height, depth] = size;
  const floor = -view.pose.p[1];
  const top = height / 2;
  const binBottom = Math.max(floor, -height / 2);
  const reachDown = binBottom - floor;
  const pad = Math.min(LEVELLING_FOOT.pad, width * 0.2, depth * 0.2);
  const cx = Math.max(0, width / 2 - pad);
  const cz = Math.max(0, depth / 2 - pad);
  const footGap = reachDown > MIN_STAND ? 0 : Math.min(REMOVER.footRise, Math.max(0.03, (top - binBottom) * 0.15));
  const lowest = mouth ? Math.max(floor + REMOVER.footRise, mouth.under - REMOVER.rail - 0.004) : Infinity;
  const frameBottom = Math.min(binBottom + footGap, lowest);
  const availH = Math.max(0.08, top - frameBottom);
  const post = Math.min(REMOVER.post, cx > 0 ? cx : width * 0.2, cz > 0 ? cz : depth * 0.2);
  const rail = Math.min(REMOVER.rail, availH * 0.15, post);
  const rimH = Math.min(REMOVER.rimHeight, availH * 0.14);
  const rimT = Math.min(REMOVER.rimWidth, width * 0.22, depth * 0.22);
  const collarH = Math.min(REMOVER.collarHeight, availH * 0.2);
  const cageTop = top - rimH;
  const panelBottom = frameBottom + rail + collarH;
  const panelTop = cageTop - rail;
  const panelH = Math.max(0.01, panelTop - panelBottom);
  const wallT = Math.min(REMOVER.wall, post * 0.5);
  const recess = 0.006; // recessed inward from the slotted upright faces so the frame stands proud
  const wallX = Math.max(0, 2 * cx - post);
  const wallZ = Math.max(0, 2 * cz - post);
  const panelY = (panelBottom + panelTop) / 2;
  const collarY = frameBottom + rail + collarH / 2;
  const rimY = top - rimH / 2;
  const wallXPos = cx + post / 2 - recess - wallT / 2;
  const wallZPos = cz + post / 2 - recess - wallT / 2;
  const floorT = Math.min(0.02, rail);
  const pieces: Piece[] = [
    piece(
      'floor',
      box([Math.max(0.02, 2 * cx - rail), floorT, Math.max(0.02, 2 * cz - rail)], 0.002),
      [0, frameBottom + floorT / 2, 0],
      'housing',
    ),
    ...perimeter('rim', rimY, rimH, rimT, width, Math.max(0.01, depth - 2 * rimT), width / 2 - rimT / 2, depth / 2 - rimT / 2, 'steel'),
    ...perimeter('wall', panelY, panelH, wallT, wallX, wallZ, wallXPos, wallZPos, 'painted'),
    ...perimeter('collar', collarY, collarH, wallT + 0.006, wallX, wallZ, wallXPos, wallZPos, 'steel'),
  ];
  const ribT = 0.012;
  const ribOut = REMOVER.rib;
  for (const [side, sz] of [
    ['n', -1],
    ['s', 1],
  ] as const)
    for (const [k, rx] of (wallX >= 0.3 ? [-wallX * 0.25, wallX * 0.25] : [0]).entries())
      pieces.push(
        piece(`rib-${side}-${k}`, box([ribT, panelH, wallT + ribOut], 0.001), [rx, panelY, sz * (wallZPos + ribOut / 2)], 'steel'),
      );
  for (const [side, sx] of [
    ['w', -1],
    ['e', 1],
  ] as const)
    for (const [k, rz] of (wallZ >= 0.3 ? [-wallZ * 0.25, wallZ * 0.25] : [0]).entries())
      pieces.push(
        piece(`rib-${side}-${k}`, box([wallT + ribOut, panelH, ribT], 0.001), [sx * (wallXPos + ribOut / 2), panelY, rz], 'steel'),
      );
  if (wallX > 0.005)
    for (const [tier, y] of [
      ['top', cageTop - rail / 2],
      ['bot', frameBottom + rail / 2],
    ] as const)
      for (const [side, z] of [
        ['n', -cz],
        ['s', cz],
      ] as const)
        pieces.push(piece(`rail-${tier}-${side}`, slotted(rail, rail, wallX, 'x'), [0, y, z], 'frame'));
  if (wallZ > 0.005)
    for (const [tier, y] of [
      ['top', cageTop - rail / 2],
      ['bot', frameBottom + rail / 2],
    ] as const)
      for (const [side, x] of [
        ['w', -cx],
        ['e', cx],
      ] as const)
        pieces.push(piece(`rail-${tier}-${side}`, slotted(rail, rail, wallZ, 'z'), [x, y, 0], 'frame'));
  const legLen = frameBottom - floor;
  for (const [i, sx, sz] of [
    [0, -1, -1],
    [1, 1, -1],
    [2, -1, 1],
    [3, 1, 1],
  ] as const) {
    pieces.push(
      piece(`post-${i}`, slotted(post, post, cageTop - frameBottom, 'y'), [sx * cx, (cageTop + frameBottom) / 2, sz * cz], 'frame'),
    );
    if (legLen > 0.02) pieces.push(...levellingLeg(String(i), sx * cx, sz * cz, frameBottom, floor, post));
    // The emitter's convention (S3-08): the same zone-coloured corner marks on the floor, so the two ends of a line read alike.
    // The foot of the leg stands on the corner itself, so each mark starts under it and comes out by the length of one of the emitter.
    const { bar, thickness } = EMITTER;
    const [hx, hz] = [width / 2, depth / 2];
    const mark = Math.min(EMITTER.mark + 2 * pad, hx, hz);
    const markY = floor + 0.001 + thickness / 2;
    pieces.push(
      piece(`mark-${i}-x`, box([mark, thickness, bar], 0), [sx * (hx - mark / 2), markY, sz * (hz - bar / 2)], 'zone'),
      piece(`mark-${i}-z`, box([bar, thickness, mark - bar], 0), [sx * (hx - bar / 2), markY, sz * (hz - bar - (mark - bar) / 2)], 'zone'),
    );
  }
  if (legLen > 0.25) {
    const braceY = floor + legLen * 0.35;
    if (wallX > 0.005)
      for (const [side, z] of [
        ['n', -cz],
        ['s', cz],
      ] as const)
        pieces.push(piece(`brace-${side}`, slotted(rail, rail, wallX, 'x'), [0, braceY, z], 'frame'));
    if (wallZ > 0.005)
      for (const [side, x] of [
        ['w', -cx],
        ['e', cx],
      ] as const)
        pieces.push(piece(`brace-${side}`, slotted(rail, rail, wallZ, 'z'), [x, braceY, 0], 'frame'));
  }
  return pieces;
}

export const FLOW: ModelFamily = {
  emitter: emitterModel,
  'stop-blade': stopBladeModel,
  pusher: pusherModel,
  'diverter-arm': diverterArmModel,
  aligner: alignerModel,
  chute: chuteModel,
  remover: removerModel,
};
