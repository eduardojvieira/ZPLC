/**
 * Conveyors (plan-vis C1): the belt, the roller conveyor, the curved conveyor, the chain transfer, the turntable and the lift. Every
 * frame is slotted aluminium profile on levelling feet (the shared helpers). What runs is known by the machine itself (PL-24, VIS-016): a
 * band by the joint that goes round with it, rollers by the key that turns in each, strands by their links, and all by the fan of the
 * motor. Still arrow heads lie on it in high contrast and with reduced motion.
 */
import type { PartView, Vec3 } from '../../contracts';
import type { Role } from '../look';
import { chainLift, curveDrive, tableDrive } from './conveyorDrives';
import {
  aboutZ,
  AIM,
  box,
  cable,
  extrusion,
  FACING,
  floorBox,
  gearMotor,
  levellingLeg,
  MIN_STAND,
  openPlate,
  piece,
  placed,
  rod,
  slotted,
  tagPlate,
  tagSize,
  turned,
  type Drive,
  type ModelContext,
  type ModelFamily,
  type Piece,
  type PieceShape,
  type Section,
} from './shared';
import { liftHoist } from './stations';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const speedOf = (view: PartView): number => num(view.state.speedMps, 0);
const isRunning = (view: PartView): boolean => Math.abs(speedOf(view)) > 1e-6;

/** `v` brought into 0 to `n`, for what goes round. */
const wrapped = (v: number, n: number): number => ((v % n) + n) % n;

/**
 * A flat arrow head about `r` from its middle to its tip, which points along +z at yaw 0. It is longer than it is wide, and notched
 * behind: a triangle of equal sides, seen in three quarters, points three ways at once.
 */
const arrow = (r: number): PieceShape =>
  extrusion(
    [
      [0, 1.3 * r],
      [0.95 * r, -r],
      [0, -0.45 * r],
      [-0.95 * r, -r],
    ],
    0.003,
    'y',
  );

/**
 * The still arrow heads of high contrast and reduced motion (PL-24) on a straight conveying surface `length` long along `axis`, at height
 * `y`: of one size on every conveyor, shown only while it runs (shape, not colour, says "running"), and pointing its way (VIS-016).
 * `margin` keeps them off the drums at the ends. A stopped part carries none, so its bounds stay its declared size (VIS-002).
 */
function directionMarks(length: number, y: number, speed: number, axis: 'x' | 'z' = 'x', margin = 0): Piece[] {
  if (Math.abs(speed) <= 1e-6) return [];
  const { markRadius: radius, markPitch: pitch } = BELT;
  const marks = Math.max(1, Math.floor(length / pitch));
  const step = length / marks;
  const yaw = axis === 'x' ? (speed >= 0 ? Math.PI / 2 : -Math.PI / 2) : speed >= 0 ? 0 : Math.PI;
  return Array.from({ length: marks }, (_, i) => (i + 0.5) * step)
    .filter((u) => u > margin + radius && u < length - margin - radius)
    .map((u, i) => {
      const along = -length / 2 + u;
      return piece(`mark-${i}`, arrow(radius), axis === 'x' ? [along, y, 0] : [0, y, along], 'mark', true, yaw);
    });
}

/** Arrow heads that lie on bright rollers, where white alone is not seen: each on a dark one, half as large again. */
const rimmed = (marks: Piece[]): Piece[] =>
  marks.flatMap((mark) => [
    piece(`rim-${mark.slot}`, arrow(1.5 * BELT.markRadius), [mark.at[0], mark.at[1] - 0.002, mark.at[2]], 'collar', true, mark.yaw),
    mark,
  ]);

/** Where the pairs of legs of a straight frame stand along it: at most 1.5 m apart. */
function legsOf(length: number): number[] {
  const pairs = Math.max(2, Math.ceil(length / 1.5) + 1);
  const span = Math.max(0, length - 0.3);
  return Array.from({ length: pairs }, (_, k) => -span / 2 + (span * k) / (pairs - 1));
}

/**
 * Legs under a straight frame whose two side rails lie at z = +-`railZ` and end at `railBottom`: pairs of slotted profile legs on
 * levelling feet, each pair with a cross brace. None for a frame close to the floor.
 */
function frameLegs(length: number, railZ: number, railBottom: number, floor: number, stops: readonly number[] = []): Piece[] {
  const legLength = railBottom - floor;
  if (legLength <= MIN_STAND) return [];
  const out: Piece[] = [];
  for (const [k, x] of legsOf(length).entries()) {
    for (const [side, z] of [
      ['a', -railZ],
      ['b', railZ],
    ] as const)
      out.push(...levellingLeg(`${k}-${side}`, x, z, railBottom, floor, BELT.leg));
    if (stops.every((stop) => Math.abs(stop - x) > 0.1))
      out.push(piece(`brace-${k}`, slotted(0.03, 0.03, 2 * railZ, 'z'), [x, floor + legLength * 0.3, 0], 'frame'));
  }
  return out;
}

/** Steel rollers across a bed `length` long and `span` wide (along z), their tops at `top`: as many as fit at `pitch`, evenly spread. */
function rollers(length: number, span: number, top: number, radius: number, pitch: number): Piece[] {
  const n = Math.max(1, Math.round(length / pitch));
  return Array.from({ length: n }, (_, k) =>
    piece(`roller-${k}`, rod(radius, span, 'z'), [-length / 2 + ((k + 0.5) * length) / n, top - radius, 0], 'steel'),
  );
}

/**
 * How far the load on rollers has gone, for their keys. With motion reduced it goes nowhere, so those of a bed that runs are drawn up,
 * where they are seen (VIS-016).
 */
const keyTravel = (view: PartView, { travel, stillMarks }: ModelContext, radius: number): number =>
  travel === 0 && stillMarks && isRunning(view) ? (radius * Math.PI) / 2 : travel;

/**
 * What shows that rollers turn (PL-24): a flat key through each, as long as the roller, whose two edges stand a little out of it. It
 * turns with the load, so a bed that runs is seen to run by its rollers.
 */
function rollerKeys(length: number, span: number, top: number, radius: number, pitch: number, travel: number): Piece[] {
  const q = aboutZ(Math.PI / 2 - travel / radius); // flat before it ever runs: nothing of it is over the surface
  return rollers(length, span, top, radius, pitch).map(({ at }, k) => ({
    ...piece(`key-${k}`, box([0.012, 2 * radius + 0.003, span - 0.02], 0), at, 'collar'),
    q,
  }));
}

// ---------------------------------------------------------------------------------------------------------------------
// Belt: a band that wraps a steel drum at each end, side frames of slotted aluminium profile that stop at the drum axes, round
// end caps that hold the drums, legs on levelling feet with cross braces, and direction marks that travel with the band
// ---------------------------------------------------------------------------------------------------------------------

export const BELT = {
  band: 0.012,
  rail: { height: 0.13, width: 0.03, lip: 0.012 },
  /** Radius of the band where it wraps an end drum; the steel drum inside it is one band thinner. */
  drum: 0.05,
  leg: 0.04,
  /** Distance between two still direction marks along the band, and the radius of each arrow head (PL-24). */
  markPitch: 0.5,
  markRadius: 0.048,
  /**
   * The joints of the band: how long each is, how many strips draw it as it bends round a drum, where the first is on a belt that never
   * ran, and how far apart two may be. The band is made of several lengths, so that one joint is on top wherever the band is: with a
   * single one, half the time an empty belt that runs showed nothing that moves (VIS-003).
   */
  joint: { length: 0.07, strips: 2, from: 0.62, apart: 0.9 },
  /** The gear motor under the drive end: its axis below the belt's surface, its radius, and how far in from the drum's axis. */
  motor: { drop: 0.215, radius: 0.055, inset: 0.19 },
  /** Below this height of the surface over the floor there is no room for the motor under the frame. */
  motorFrom: 0.35,
} as const;

/** The band, its return run, the side frames, and the end drums with their caps, of a belt `length` by `width` whose top is `top`. */
function beltBed(length: number, width: number, top: number, running: boolean): Piece[] {
  const { band, rail, drum } = BELT;
  const cloth: Role = running ? 'bandRun' : 'band';
  const railZ = width / 2 + rail.width / 2;
  const axle = length / 2 - drum; // x of each drum's axis; the band's flat runs lie between the two
  const axleY = top - drum;
  const pieces: Piece[] = [
    piece('band', box([2 * axle, band, width], 0.002), [0, top - band / 2, 0], cloth),
    piece('return', box([2 * axle, band, width], 0.002), [0, axleY - drum + band / 2, 0], cloth),
    piece('rail-a', slotted(rail.width, rail.height, 2 * axle, 'x'), [0, top + rail.lip - rail.height / 2, -railZ], 'frame'),
    piece('rail-b', slotted(rail.width, rail.height, 2 * axle, 'x'), [0, top + rail.lip - rail.height / 2, railZ], 'frame'),
  ];
  for (const [end, x] of [
    ['a', -axle],
    ['b', axle],
  ] as const) {
    pieces.push(piece(`wrap-${end}`, rod(drum, width, 'z'), [x, axleY, 0], cloth));
    pieces.push(piece(`drum-${end}`, rod(drum - band, width + 2 * rail.width, 'z'), [x, axleY, 0], 'steel'));
    for (const side of [-1, 1]) {
      const z = side * (railZ + rail.width / 2);
      pieces.push(piece(`cap-${end}${side}`, rod(drum, 0.008, 'z'), [x, axleY, z + side * 0.004], 'steel'));
      pieces.push(piece(`nut-${end}${side}`, rod(0.012, 0.01, 'z'), [x, axleY, z + side * 0.013], 'steel'));
    }
  }
  return pieces;
}

/**
 * The vulcanised joints where the lengths of the band meet (PL-24): paler strips that go round with it, over the top, round the drum and
 * back underneath, so the eye can follow one place of a band that runs. In strips, so they bend round the drum.
 */
function beltJoints(length: number, width: number, top: number, travel: number): Piece[] {
  const { drum, joint } = BELT;
  const run = length - 2 * drum; // of each flat run
  const turn = Math.PI * drum;
  const loop = 2 * (run + turn);
  const lift = 0.0006; // over the band, and no more
  const strip = joint.length / joint.strips;
  const joints = Math.max(1, Math.ceil(loop / Math.max(joint.length, Math.min(joint.apart, run - 2 * joint.length))));
  return Array.from({ length: joints * joint.strips }, (_, k) => {
    const along = Math.floor(k / joint.strips) * (loop / joints) + (k % joint.strips) * strip;
    const s = (((run * joint.from + travel + along) % loop) + loop) % loop;
    // Where the strip is on the loop, and how far it has turned about the axis of the drums.
    let at: Vec3;
    let turned = 0;
    if (s < run) at = [-run / 2 + s, top + lift, 0];
    else if (s < run + turn) {
      turned = -(s - run) / drum;
      at = [run / 2 + Math.sin(-turned) * (drum + lift), top - drum + Math.cos(turned) * (drum + lift), 0];
    } else if (s < 2 * run + turn) {
      turned = Math.PI;
      at = [run / 2 - (s - run - turn), top - 2 * drum - lift, 0];
    } else {
      turned = Math.PI - (s - 2 * run - turn) / drum;
      at = [-run / 2 + Math.sin(-turned) * (drum + lift), top - drum + Math.cos(turned) * (drum + lift), 0];
    }
    const p = piece(`joint-${k}`, box([strip, 0.0012, width - 0.004], 0), at, 'joint');
    p.q = aboutZ(turned);
    return p;
  });
}

/** Half a turn about the vertical: the drive of the other side is this one turned round, never mirrored, as the same motor would be. */
const turnedRound = (pieces: Piece[]): Piece[] =>
  pieces.map((p) => {
    const [x, y, z, w] = p.q ?? [0, 0, 0, 1];
    return { ...p, at: [-p.at[0], p.at[1], -p.at[2]], q: [z, w, -x, -y] };
  });

/** What a drive has to know of the straight conveyor that it hangs from, in the conveyor's frame. */
interface Bed {
  /** The foot of the rails, and the middle of them. */
  under: number;
  railY: number;
  /** What the chain drives at an end: how far in from it, how high, and the radius of the cover there. */
  inset: number;
  axleY: number;
  cover: number;
}
function bedOf(view: PartView): Bed {
  const top = view.pose.size[1] / 2;
  const { rail, drum } = BELT;
  if (view.part === 'belt') {
    const under = top + rail.lip - rail.height;
    return { under, railY: under + rail.height / 2, inset: drum, axleY: top - drum, cover: drum - 0.001 };
  }
  const chain = view.part === 'chain-transfer';
  const [length] = view.pose.size;
  const [radius, pitch, height] = chain
    ? [CHAIN.radius, CHAIN.pitch, CHAIN.rail.height]
    : [ROLLER.radius, ROLLER.pitch, ROLLER.rail.height];
  const under = top - (chain ? CHAIN.radius : ROLLER.proud) - height;
  return {
    under,
    railY: under + height / 2,
    inset: length / Math.max(1, Math.round(length / pitch)) / 2,
    axleY: top - radius,
    cover: 0.034,
  };
}

/** The drive of a conveyor of rollers, its fan as far round as the load has gone. */
const drivenBy = (view: PartView, drive: Drive | null | undefined, travel: number): Piece[] =>
  drive
    ? drivePieces(view, drive).map((p) => (p.slot === 'motor-fan' ? { ...p, q: turned(p.q!, aboutZ(-fanTurn(drive, travel))) } : p))
    : [];

/** How far the fan of a drive has turned when its belt has travelled this far: slow enough to be followed. */
const fanTurn = (drive: Drive, travel: number): number => travel * 9 * drive.side;

/**
 * What moves the belt (PL-10): a gear motor slung under the frame, its terminal box with the cable that comes up from the floor along a
 * leg, its fan under a guard, and the cover of its chain: outside the rail up to the shaft at the end, or inside the rails.
 */
export function drivePieces(view: PartView, drive: Drive): Piece[] {
  const [length, thickness, width] = view.pose.size;
  const [top, floor] = [thickness / 2, -view.pose.p[1]];
  const { rail, drum, motor } = BELT;
  const { under, inset, axleY, cover: r } = bedOf(view);
  // From the middle the chain goes up between the rails, to the return run or to the rollers; the sides of a chain transfer are taken by
  // what it hands over to, so its drive is always between them.
  const inside = drive.end === 0 || view.part === 'chain-transfer';
  const driven = view.part === 'belt' ? top - 2 * drum : axleY - (top - axleY);
  // Drawn with the gearbox on the side of +z, and turned round for the other.
  const { side } = drive;
  const end = drive.end * side;
  const face = width / 2 + rail.width; // the outer face of a rail
  const x = drive.x * side;
  const y = top - motor.drop;
  const gearZ = width / 2 - motor.radius - 0.02;
  const made = gearMotor('motor', [x, y, gearZ], {
    radius: motor.radius,
    body: Math.max(0.12, Math.min(0.3, width - 0.28)),
    shaft: (inside ? width / 2 - 0.004 : face) - gearZ - motor.radius,
    boxSide: end === 1 ? -1 : 1,
  });
  const pieces: Piece[] = [
    // Hung from both rails by a plate that the gearbox is bolted to.
    piece('drive-plate', box([0.15, 0.008, 2 * face - 0.004], 0.001), [x, under - 0.004, 0], 'steel'),
    piece('drive-neck', box([0.088, under - 0.008 - y, 0.078], 0.004), [x, (under - 0.008 + y) / 2, gearZ], 'motor'),
    ...made.pieces,
  ];
  // The chain cover: one plate with round ends, about the shaft of the gearbox at one and what the chain drives at the other.
  const cover = 0.02;
  const [dx, dy] = inside ? [0, driven - r - y] : [end * (length / 2 - inset) - x, axleY - y];
  const reach = Math.hypot(dx, dy);
  const half = Array.from({ length: 13 }, (_, i) => -Math.PI / 2 + (i / 12) * Math.PI);
  const outline: Section = [
    ...half.map((t) => [reach / 2 + r * Math.cos(t), r * Math.sin(t)] as const),
    ...half.map((t) => [-reach / 2 - r * Math.cos(t), -r * Math.sin(t)] as const),
  ];
  const coverZ = inside ? width / 2 - 0.004 - cover / 2 : face + 0.001 + cover / 2;
  pieces.push(
    { ...piece('chain-cover', extrusion(outline, cover, 'z'), [x + dx / 2, y + dy / 2, coverZ], 'painted'), q: aboutZ(Math.atan2(dy, dx)) },
    piece('chain-cover-bolt', rod(0.007, 0.004, 'z'), [x + dx / 2, y + dy / 2, coverZ + cover / 2 + 0.002], 'steel'),
  );
  // The cable: from the terminal box in a sag to its leg and down it to the floor.
  const from = made.gland;
  const path: Vec3[] = [from, [from[0], from[1] - 0.05, from[2]]];
  if (drive.leg) {
    const [legX, legZ] = [drive.leg[0] * side, drive.leg[1] * side * (width / 2 + rail.width / 2)];
    const way = Math.sign(from[0] - legX) || 1; // it goes down on the near side of the leg
    const at = legX + way * (BELT.leg / 2 + 0.01);
    path.push(
      [(from[0] + at) / 2, from[1] - 0.075, (from[2] + legZ) / 2],
      [at, from[1] - 0.07, legZ],
      [at, floor + 0.05, legZ],
      [at + way * 0.03, floor + 0.008, legZ],
      [at + way * 0.1, floor + 0.008, legZ],
    );
  } else path.push([from[0], floor + 0.05, from[2]], [from[0], floor + 0.008, from[2] - 0.03], [from[0], floor + 0.008, from[2] - 0.08]);
  pieces.push(cable('cable', path, 0.006), ...floorBox('cable', path.at(-1)!, floor));
  return side === 1 ? pieces : turnedRound(pieces);
}

/** The ways to drive a belt, the best first: from the end its load goes to, from the other end, then from between two pairs of legs. */
export function drivesOf(view: PartView): Drive[] {
  const [length, thickness] = view.pose.size;
  if (view.pose.p[1] + thickness / 2 < BELT.motorFrom) return [];
  const axle = length / 2 - bedOf(view).inset;
  const legs = legsOf(length);
  const out: Drive[] = [];
  const add = (end: Drive['end'], x: number): void => {
    const near = [...legs].sort((p, q) => Math.abs(p - x) - Math.abs(q - x)).slice(0, 2);
    for (const side of [1, -1] as const)
      for (const leg of [...near.flatMap((at) => [[at, -side] as const, [at, side] as const]), null])
        out.push({ end, side, x, leg: leg as Drive['leg'] });
  };
  for (const end of [1, -1] as const) for (const inset of [BELT.motor.inset, BELT.motor.inset + 0.12]) add(end, end * (axle - inset));
  for (let k = legs.length - 1; k > 0; k--) for (const share of [0.5, 0.35, 0.65]) add(0, legs[k - 1]! + (legs[k]! - legs[k - 1]!) * share);
  return out;
}

/** What holds the drums and stiffens the frame: a bolted plate with the bearing at each end of a rail, a tensioner at the tail, gussets. */
function beltHardware(length: number, width: number, top: number, floor: number, drive: Drive | null): Piece[] {
  const { rail, drum } = BELT;
  const face = width / 2 + rail.width;
  const axle = length / 2 - drum;
  const axleY = top - drum;
  const pieces: Piece[] = [];
  for (const [end, e] of [
    ['a', -1],
    ['b', 1],
  ] as const)
    for (const side of [-1, 1] as const) {
      const id = `${end}${side}`;
      const z = side * (face + 0.003);
      pieces.push(piece(`plate-${id}`, box([0.15, 0.1, 0.006], 0.001), [e * (axle - 0.075), axleY, z], 'steel'));
      for (const [k, dx, dy] of [
        [0, 0.13, 0.032],
        [1, 0.13, -0.032],
        [2, 0.085, 0.032],
      ] as const)
        pieces.push(
          piece(`plate-bolt-${id}-${k}`, rod(0.0065, 0.005, 'z'), [e * (axle - dx), axleY + dy, side * (face + 0.0085)], 'steel'),
        );
      if (drive?.end === e && side === drive.side) continue; // the chain cover is over the bearing
      pieces.push(piece(`bearing-${id}`, rod(0.03, 0.006, 'z'), [e * axle, axleY, side * (face + 0.011)], 'collar'));
      if (drive?.end === e) continue;
      // The tail end: a screw that pulls the drum's bearing back and keeps the band tight.
      pieces.push(
        piece(
          `tension-block-${id}`,
          box([0.016, 0.022, 0.014], 0.002),
          [e * (axle - 0.108), axleY - 0.004, side * (face + 0.013)],
          'steel',
        ),
        piece(`tension-screw-${id}`, rod(0.0045, 0.085, 'x'), [e * (axle - 0.07), axleY - 0.004, side * (face + 0.013)], 'steel'),
      );
    }
  return [...pieces, ...gussets(length, width, top + rail.lip - rail.height, floor)];
}

/** The corner plates between the legs of a straight frame and its rails. */
function gussets(length: number, width: number, railBottom: number, floor: number): Piece[] {
  const { rail } = BELT;
  const pieces: Piece[] = [];
  if (railBottom - floor > 0.2) {
    const [half, g] = [BELT.leg / 2, 0.075];
    for (const [k, x] of legsOf(length).entries())
      for (const side of [-1, 1] as const)
        for (const dir of [-1, 1] as const) {
          const corner: Section =
            dir === 1
              ? [
                  [-g / 2, g / 2],
                  [-g / 2, -g / 2],
                  [g / 2, g / 2],
                ]
              : [
                  [g / 2, g / 2],
                  [-g / 2, g / 2],
                  [g / 2, -g / 2],
                ];
          pieces.push(
            piece(
              `gusset-${k}${side}${dir}`,
              extrusion(corner, 0.006, 'z'),
              [x + dir * (half + g / 2), railBottom - g / 2, side * (width / 2 + rail.width / 2)],
              'steel',
            ),
          );
        }
  }
  return pieces;
}

/** A low guide along a side of the belt where nothing comes on, goes off or looks across: a strip on posts bolted to the rail. */
function sideGuide(length: number, width: number, top: number, side: 1 | -1): Piece[] {
  const { rail, drum } = BELT;
  const span = length - 2 * drum - 0.2;
  const z = side * (width / 2 + rail.width / 2);
  const posts = Math.max(2, Math.round(span / 0.55));
  const base = top + rail.lip;
  return [
    piece(`guide-${side}`, box([span, 0.032, 0.01], 0.003), [0, top + 0.07, z - side * 0.012], 'rubber'),
    piece(`guide-back-${side}`, box([span, 0.014, 0.006], 0.001), [0, top + 0.07, z - side * 0.004], 'steel'),
    ...Array.from({ length: posts }, (_, k) =>
      piece(
        `guide-post-${side}-${k}`,
        box([0.018, 0.082, 0.006], 0.001),
        [-span / 2 + 0.06 + ((span - 0.12) * k) / (posts - 1), base + 0.031, z + side * 0.002],
        'steel',
      ),
    ),
  ];
}

/** Where the name plate of a belt may be along it: the best is near the end the load comes from. */
export function platesOf(view: PartView): number[] {
  const [length] = view.pose.size;
  const { width } = tagSize(view.name, length * 0.4);
  const [from, to] = [-length / 2 + 0.36 + width / 2, length / 2 - 0.2 - width / 2];
  return Array.from({ length: Math.max(1, Math.floor((to - from) / 0.06) + 1) }, (_, k) => from + k * 0.06);
}

/** Where it may be if those are taken or hidden: nearer that end, up to the plate of the bearing. */
export function platesNearEnd(view: PartView): number[] {
  const first = platesOf(view)[0]!;
  return [0.05, 0.1, 0.14].map((back) => first - back);
}

/** The name plate of a belt on the rail of one side, `x` along it. */
export function beltPlate(view: PartView, side: 1 | -1, x: number): Piece[] {
  const [length, , width] = view.pose.size;
  const { railY, under } = bedOf(view);
  const face = side * (width / 2 + BELT.rail.width);
  const [id, facing] = side === 1 ? (['front', FACING.front] as const) : (['back', FACING.back] as const);
  if (view.part !== 'chain-transfer') return tagPlate(id, view.name, [x, railY, face], facing, length * 0.4);
  // What a chain transfer hands over to stands against its rails: its name hangs under them.
  return [
    piece(`tag-stay-${id}`, box([0.03, 0.03, 0.012], 0), [x, under - 0.012, face + side * 0.002], 'steel'),
    ...openPlate(id, view.name, [x, under - 0.044, face + side * 0.008], facing, length * 0.4),
  ];
}

/** The room that a guide on one side of a belt needs, as a box in the belt's frame: what rides on it passes there too. */
export function guideRoom(view: PartView, side: 1 | -1): [lo: Vec3, hi: Vec3] {
  const [length, thickness, width] = view.pose.size;
  const [near, far] = [side * (width / 2), side * (width / 2 + 0.45)];
  return [
    [-length / 2 - 0.1, thickness / 2 - 0.1, Math.min(near, far)],
    [length / 2 + 0.1, thickness / 2 + 0.6, Math.max(near, far)],
  ];
}

function beltModel(view: PartView, context: ModelContext): Piece[] {
  const [length, thickness, width] = view.pose.size;
  const top = thickness / 2;
  const floor = -view.pose.p[1];
  const { rail, drum } = BELT;
  const drive = context.layout?.drive ?? null;
  // What goes round while it runs; the rest is made once and handed out again.
  const kept = context.kept ?? {};
  const moving = () => {
    const joints = beltJoints(length, width, top, context.travel);
    const { fan } = kept;
    return fan ? [...joints, { ...fan, q: turned(fan.q!, aboutZ(-fanTurn(drive!, context.travel))) }] : joints;
  };
  const key = JSON.stringify([speedOf(view), Boolean(context.stillMarks), Boolean(context.parts)]);
  if (kept.key === key) return [...kept.pieces!, ...moving()];
  const pieces = [
    ...beltBed(length, width, top, isRunning(view)),
    ...frameLegs(length, width / 2 + rail.width / 2, top + rail.lip - rail.height, floor, context.stops),
  ];
  const finish = (): Piece[] => {
    const fan = pieces.find((p) => p.slot === 'motor-fan');
    Object.assign(kept, { key, pieces: pieces.filter((p) => p !== fan), fan });
    return [...kept.pieces!, ...moving()];
  };
  if (context.stillMarks) pieces.push(...directionMarks(length, top + 0.002, speedOf(view), 'x', drum));
  // What needs to know the rest of the scene: a belt alone is its band and its frame.
  if (!context.parts) return finish();
  pieces.push(...beltHardware(length, width, top, floor, drive));
  if (drive) pieces.push(...drivePieces(view, drive));
  for (const side of [-1, 1] as const) {
    if (context.layout?.guides[side === 1 ? 1 : 0]) pieces.push(...sideGuide(length, width, top, side));
    pieces.push(...beltPlate(view, side, context.layout?.plates[side === 1 ? 1 : 0] ?? platesOf(view)[0]!));
  }
  return finish();
}

// ---------------------------------------------------------------------------------------------------------------------
// Roller conveyor: a row of steel rollers that stand proud of two slotted side frames, on levelling legs
// ---------------------------------------------------------------------------------------------------------------------

export const ROLLER = {
  radius: 0.025,
  pitch: 0.1,
  rail: { width: 0.03, height: 0.1 },
  proud: 0.01,
} as const;

/** What a bed of rollers has in a scene: the end of the axle of each roller through both rails, the gussets, the drive and the names. */
function rollerHardware(view: PartView, context: ModelContext): Piece[] {
  const [length, , width] = view.pose.size;
  const { axleY, inset, under } = bedOf(view);
  const face = width / 2 + BELT.rail.width;
  const n = Math.round(length / (2 * inset));
  return [
    ...Array.from({ length: n }, (_, k) => k).flatMap((k) =>
      [-1, 1].map((side, i) =>
        piece(`axle-${k}-${'ab'[i]}`, rod(0.008, 0.006, 'z'), [(2 * k + 1) * inset - length / 2, axleY, side * (face + 0.003)], 'steel'),
      ),
    ),
    ...gussets(length, width, under, -view.pose.p[1]),
    ...drivenBy(view, context.layout?.drive, context.travel),
    ...([-1, 1] as const).flatMap((side) => beltPlate(view, side, context.layout?.plates[side === 1 ? 1 : 0] ?? platesOf(view)[0]!)),
  ];
}

function rollerModel(view: PartView, context: ModelContext): Piece[] {
  const [length, thickness, width] = view.pose.size;
  const top = thickness / 2;
  const { rail, proud } = ROLLER;
  const railZ = width / 2 + rail.width / 2;
  const railTop = top - proud;
  return [
    ...rollers(length, width, top, ROLLER.radius, ROLLER.pitch),
    piece('rail-a', slotted(rail.width, rail.height, length, 'x'), [0, railTop - rail.height / 2, -railZ], 'frame'),
    piece('rail-b', slotted(rail.width, rail.height, length, 'x'), [0, railTop - rail.height / 2, railZ], 'frame'),
    ...frameLegs(length, railZ, railTop - rail.height, -view.pose.p[1], context.stops),
    ...rollerKeys(length, width, top, ROLLER.radius, ROLLER.pitch, keyTravel(view, context, ROLLER.radius)),
    ...(context.stillMarks ? rimmed(directionMarks(length, top + 0.0035, speedOf(view))) : []),
    ...(context.parts ? rollerHardware(view, context) : []),
  ];
}

// ---------------------------------------------------------------------------------------------------------------------
// Curved conveyor: a quarter-turn band between end drums, side frames in straight lengths of slotted profile along both edges,
// and legs on levelling feet with radial braces. The view's origin is the arc's centre; the band sweeps x >= 0, z <= 0.
// ---------------------------------------------------------------------------------------------------------------------

/** Straight lengths of profile per side frame, and the steps of each edge of the band's outline. */
export const CURVE = { railSegments: 8, steps: 24 } as const;

/**
 * A flat annular sector between radii `inner` and `outer` and the angles `from` to `to` (from +x towards -z), `height` thick, its
 * top at `top`. The outline is centred on its own box, so the piece's bounds are the sector's.
 */
function sector(slot: string, role: Role, inner: number, outer: number, from: number, to: number, height: number, top: number): Piece {
  const n = CURVE.steps;
  const at = (r: number, i: number): [number, number] => {
    const t = from + ((to - from) * i) / n;
    return [r * Math.cos(t), -r * Math.sin(t)];
  };
  const outline = [...Array.from({ length: n + 1 }, (_, i) => at(outer, i)), ...Array.from({ length: n + 1 }, (_, i) => at(inner, n - i))];
  const mid = (k: 0 | 1) => (Math.min(...outline.map((p) => p[k])) + Math.max(...outline.map((p) => p[k]))) / 2;
  const [cx, cz] = [mid(0), mid(1)];
  return piece(
    slot,
    extrusion(
      outline.map(([x, z]) => [x - cx, z - cz] as const),
      height,
      'y',
    ),
    [cx, top - height / 2, cz],
    role,
  );
}

function curvedModel(view: PartView, context: ModelContext): Piece[] {
  const [width, thickness] = view.pose.size;
  const outer = num(view.state.radius, width);
  const inner = Math.max(0, outer - width);
  const centre = (inner + outer) / 2;
  // ponytail: the core builds quarter turns only (angleDeg 90), which keeps the end drums square to the axes; read angleDeg if
  // another sweep is ever published.
  const sweep = Math.PI / 2;
  const top = thickness / 2;
  const floor = -view.pose.p[1];
  const { band, rail, drum } = BELT;
  const end = drum / centre; // the flat run of the band stops a drum's radius short of each end, where it wraps the drum
  const axleY = top - drum;
  const role: Role = isRunning(view) ? 'bandRun' : 'band';
  const at = (r: number, theta: number, y: number): Vec3 => [r * Math.cos(theta), y, -r * Math.sin(theta)];
  const pieces: Piece[] = [
    sector('band', role, inner, outer, end, sweep - end, band, top),
    sector('return', role, inner, outer, end, sweep - end, band, axleY - drum + band),
  ];
  // The end drums, each along the radius at its end: 'a' on -z (the 'in' end of a right-hand curve), 'b' on +x.
  for (const [e, at0, axis] of [
    ['a', [drum, axleY, -centre], 'z'],
    ['b', [centre, axleY, -drum], 'x'],
  ] as const) {
    pieces.push(piece(`wrap-${e}`, rod(drum, width, axis), [...at0], role));
    pieces.push(piece(`drum-${e}`, rod(drum - band, width + 2 * rail.width, axis), [...at0], 'steel'));
  }
  // Side frames: straight lengths of profile tangent to each edge, a little longer than the chord so their outer faces meet.
  const step = (sweep - 2 * end) / CURVE.railSegments;
  const railY = top + rail.lip - rail.height / 2;
  const edges = [
    ['in', inner - rail.width / 2],
    ['out', outer + rail.width / 2],
  ] as const;
  for (const [side, r] of edges) {
    const length = (2 * r + rail.width) * Math.tan(step / 2);
    for (let k = 0; k < CURVE.railSegments; k++) {
      const theta = end + (k + 0.5) * step;
      const shape = slotted(rail.width, rail.height, length, 'x');
      pieces.push(piece(`rail-${side}-${k}`, shape, at(r, theta, railY), 'frame', true, theta + Math.PI / 2));
    }
  }
  // Legs under both side frames, 0.25 m in from each end along the centreline, with a radial brace between each pair.
  const railBottom = top + rail.lip - rail.height;
  const legLength = railBottom - floor;
  const arc = centre * sweep;
  if (legLength > MIN_STAND) {
    const pairs = Math.max(2, Math.ceil(arc / 1.5) + 1);
    const first = Math.min(0.25, arc / 4) / centre;
    for (let k = 0; k < pairs; k++) {
      const theta = first + ((sweep - 2 * first) * k) / (pairs - 1);
      for (const [side, r] of edges) {
        const [x, , z] = at(r, theta, 0);
        pieces.push(...levellingLeg(`${k}-${side}`, x, z, railBottom, floor, BELT.leg));
      }
      const brace = slotted(0.03, 0.03, width + rail.width, 'x');
      pieces.push(piece(`brace-${k}`, brace, at(centre, theta, floor + legLength * 0.3), 'frame', true, theta));
    }
  }
  if (context.parts)
    pieces.push(
      ...curveDrive(
        view,
        { inner, outer, top, drum, rail: rail.width, railY, railBottom, tagAt: end + (CURVE.railSegments / 2 + 0.5) * step, floor },
        context.travel * 9,
      ),
    );
  // The joints of the band go round from the 'in' end on -z to the 'out' end on +x, as many as keep one on top.
  // ponytail: the view does not publish the hand; a left-hand curve runs from +x to -z, so what moves on it goes backwards until the core
  // publishes `hand` in the curved view's state.
  const { joint, markRadius, markPitch } = BELT;
  const flat = arc - 2 * drum - joint.length;
  const joints = Math.max(1, Math.ceil(flat / joint.apart));
  for (let i = 0; i < joints; i++) {
    const s = drum + joint.length / 2 + wrapped((i + joint.from) * (flat / joints) + context.travel, flat);
    const theta = sweep - s / centre;
    const strip = box([width - 0.004, 0.0012, joint.length], 0);
    pieces.push(piece(`joint-${i}`, strip, at(centre, theta, top + 0.0006), 'joint', true, theta));
  }
  const speed = speedOf(view);
  const marks = context.stillMarks && isRunning(view) ? Math.max(1, Math.floor(arc / markPitch)) : 0;
  for (let i = 0; i < marks; i++) {
    const theta = sweep - ((i + 0.5) * (arc / marks)) / centre;
    const yaw = speed >= 0 ? theta : theta + Math.PI;
    pieces.push(piece(`mark-${i}`, arrow(markRadius), at(centre, theta, top + 0.002), 'mark', true, yaw));
  }
  return pieces;
}

// ---------------------------------------------------------------------------------------------------------------------
// Chain transfer: a roller bed in a slotted frame on levelling legs, with dark chain strands between the rollers that rise above
// them to carry items across. The view's pose rises with the strands; the bed, the frame and the legs stay where they stand.
// ---------------------------------------------------------------------------------------------------------------------

export const CHAIN = {
  radius: 0.025,
  pitch: 0.125,
  /**
   * How far the strands rise: the catalogue default of liftM. ponytail: the view does not publish liftM, so a chain transfer with
   * another lift draws its bed that much off its place while it rises; publish liftM in the view if a scene ever sets it.
   */
  lift: 0.05,
  /** How far the tops of the strands lie under the tops of the rollers while lowered. */
  sink: 0.008,
  strand: { width: 0.03, height: 0.09 },
  /** The links that stand up from a strand: how long each is and how far apart they may be. */
  link: { length: 0.02, pitch: 0.09 },
  rail: { width: 0.03, height: 0.1 },
} as const;

function chainModel(view: PartView, context: ModelContext): Piece[] {
  const [length, thickness, width] = view.pose.size;
  const top = thickness / 2;
  const f = Math.min(1, Math.max(0, num(view.state.fraction, 0)));
  const bed = top - f * CHAIN.lift; // the tops of the rollers, which do not rise
  const { rail, strand } = CHAIN;
  const railZ = width / 2 + rail.width / 2;
  const railTop = bed - CHAIN.radius; // at the rollers' axes: a raised item passes over the frame
  const n = Math.max(1, Math.round(length / CHAIN.pitch));
  const pieces: Piece[] = rollers(length, width, bed, CHAIN.radius, CHAIN.pitch);
  // A strand in every other gap between two rollers, its top under the rollers' while lowered and the conveying surface raised.
  const strandTop = top - (1 - f) * CHAIN.sink;
  for (let k = 0; 2 * k + 1 < n; k++) {
    const x = -length / 2 + ((2 * k + 1) * length) / n;
    pieces.push(piece(`strand-${k}`, box([strand.width, strand.height, width], 0.003), [x, strandTop - strand.height / 2, 0], 'rubber'));
  }
  pieces.push(
    piece('rail-a', slotted(rail.width, rail.height, length, 'x'), [0, railTop - rail.height / 2, -railZ], 'frame'),
    piece('rail-b', slotted(rail.width, rail.height, length, 'x'), [0, railTop - rail.height / 2, railZ], 'frame'),
    ...frameLegs(length, railZ, railTop - rail.height, -view.pose.p[1], context.stops),
  );
  const xs = pieces.filter((p) => p.slot.startsWith('strand-')).map((p) => p.at[0]);
  if (context.parts) {
    for (const [k, x] of xs.entries())
      for (const side of [-1, 1] as const) {
        const at: Vec3 = [x, strandTop - 0.034, side * (width / 2 - 0.034)];
        pieces.push(piece(`sprocket-${k}-${side > 0 ? 'b' : 'a'}`, rod(0.026, strand.width + 0.014, 'x'), at, 'steel'));
      }
    // What is bolted to the bed does not rise with the view: it is made for the bed, and put back by as much.
    const rise = f * CHAIN.lift;
    const [px, py, pz] = view.pose.p;
    const still: PartView = { ...view, pose: { ...view.pose, p: [px, py - rise, pz] } };
    const { under } = bedOf(still);
    const lift = chainLift({
      ...{ x: legsOf(length).length % 2 === 0 ? 0 : 0.14, strands: top - CHAIN.sink - strand.height, rise: CHAIN.lift + CHAIN.sink, up: f },
      told: [view.signals.lowered, view.signals.raised],
      ...{ ends: [xs[0]!, xs.at(-1)!], railZ, railBottom: under, floor: -still.pose.p[1] },
    });
    pieces.push(...placed([...rollerHardware(still, context), ...lift], [0, -rise, 0], AIM['+z']));
  }
  // Lowered, the rollers carry along x; raised, the strands carry across, along z.
  const across = view.state.axis === 'z';
  pieces.push(...rollerKeys(length, width, bed, CHAIN.radius, CHAIN.pitch, across ? 0 : keyTravel(view, context, CHAIN.radius)));
  // The links that stand up from each strand, as many as fit, go with it.
  const { link } = CHAIN;
  const room = width - link.length;
  const links = Math.max(1, Math.round(room / link.pitch));
  for (const [k, x] of xs.entries())
    for (let i = 0; i < links; i++) {
      const z = wrapped(((i + 0.5) * room) / links + (across ? context.travel : 0), room) - room / 2;
      pieces.push(piece(`link-${k}-${i}`, box([strand.width + 0.004, 0.004, link.length], 0), [x, strandTop - 0.0015, z], 'steel'));
    }
  if (context.stillMarks) pieces.push(...directionMarks(across ? width : length, top + 0.002, speedOf(view), across ? 'z' : 'x'));
  return pieces;
}

// ---------------------------------------------------------------------------------------------------------------------
// Turntable: a deck of rollers between two slotted rails on a slewing ring, over a square base frame on levelling legs. The view's
// pose turns with the deck; the base frame and its legs turn back by the same angle, so they stay where they stand.
// ---------------------------------------------------------------------------------------------------------------------

export const TABLE = { radius: 0.025, pitch: 0.1, rail: { width: 0.03, height: 0.08 }, deck: 0.015, ring: 0.03, base: 0.04 } as const;

function turntableModel(view: PartView, context: ModelContext): Piece[] {
  const [size, thickness] = view.pose.size;
  const top = thickness / 2;
  const floor = -view.pose.p[1];
  const { rail, deck, ring, base } = TABLE;
  const railTop = top - ROLLER.proud;
  const railZ = size / 2 - rail.width / 2;
  const deckTop = railTop - rail.height;
  const ringTop = deckTop - deck;
  const pieces: Piece[] = [
    ...rollers(size, size - 2 * rail.width, top, TABLE.radius, TABLE.pitch),
    piece('rail-a', slotted(rail.width, rail.height, size, 'x'), [0, railTop - rail.height / 2, -railZ], 'frame'),
    piece('rail-b', slotted(rail.width, rail.height, size, 'x'), [0, railTop - rail.height / 2, railZ], 'frame'),
    piece('deck', box([size, deck, size], 0.003), [0, deckTop - deck / 2, 0], 'painted'),
    piece('ring', rod(0.3 * size, ring, 'y'), [0, ringTop - ring / 2, 0], 'steel'),
    // Asymmetric deck marks: an entry bar across -x and a side index on the +z rail only (offset toward exit).
    piece('entry-bar', box([0.024, 0.02, size - 2 * rail.width], 0.002), [-size / 2 + 0.012, railTop - 0.01, 0], 'safety'),
    piece('side-index', box([0.38 * size, 0.01, rail.width], 0.002), [0.12 * size, railTop + 0.005, railZ], 'safety'),
  ];
  // The base, in its own frame: a square of profile under the ring, a fixed +x index, and a corner leg on a levelling foot.
  const b = size / 2 - 0.07;
  const frameY = ringTop - ring - base / 2;
  const fixed: Piece[] = [
    piece('frame-a', slotted(base, base, 2 * b + base, 'x'), [0, frameY, -b], 'frame'),
    piece('frame-b', slotted(base, base, 2 * b + base, 'x'), [0, frameY, b], 'frame'),
    piece('frame-c', slotted(base, base, 2 * b - base, 'z'), [-b, frameY, 0], 'frame'),
    piece('frame-d', slotted(base, base, 2 * b - base, 'z'), [b, frameY, 0], 'frame'),
    piece('base-index', box([0.024, base, 0.14], 0.002), [b + base / 2 + 0.012, frameY, 0], 'safety'),
  ];
  const corners = [
    [-b, -b],
    [b, -b],
    [-b, b],
    [b, b],
  ] as const;
  if (frameY - base / 2 - floor > MIN_STAND)
    corners.forEach(([x, z], k) => fixed.push(...levellingLeg(String(k), x, z, frameY - base / 2, floor, base)));
  // The deck has turned by angleDeg towards +z from the base; in the deck's frame the base turns back by as much.
  const a = (num(view.state.angleDeg, 0) * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  for (const p of fixed) pieces.push({ ...p, at: [p.at[0] * c + p.at[2] * s, p.at[1], -p.at[0] * s + p.at[2] * c], yaw: p.yaw + a });
  if (context.parts)
    pieces.push(...placed(tableDrive(view, { b, y: frameY, rail: base, floor }, a), [0, 0, 0], [0, Math.sin(a / 2), 0, Math.cos(a / 2)]));
  // A large directional arrow spanning most of the deck along +x (tail on -x, arrowhead toward +x).
  pieces.push(
    piece('arrow-shaft', box([0.44 * size, 0.004, 0.09 * size], 0.001), [-0.12 * size, top + 0.002, 0], 'mark'),
    piece('arrow', arrow(0.21 * size), [0.16 * size, top + 0.003, 0], 'mark', true, Math.PI / 2),
  );
  // The still marks lie on both sides of the arrow, which it has whether it runs or not.
  if (context.stillMarks)
    for (const side of [-1, 1])
      for (const mark of directionMarks(size, top + 0.002, speedOf(view)))
        pieces.push({ ...mark, slot: `${mark.slot}-${side > 0 ? 'b' : 'a'}`, at: [mark.at[0], mark.at[1], side * 0.32 * size] });
  return [...pieces, ...rollerKeys(size, size - 2 * rail.width, top, TABLE.radius, TABLE.pitch, keyTravel(view, context, TABLE.radius))];
}

// ---------------------------------------------------------------------------------------------------------------------
// Lift: a short belt platform carried by guide blocks between four slotted posts on levelling feet, with a beam along the top of
// each side and the drive on one of them. The view's pose travels with the platform; the posts stand on the floor and reach above
// its top level, so the lift's box does not change as it travels.
// ---------------------------------------------------------------------------------------------------------------------

export const LIFT = {
  post: 0.06,
  /** Between the outer face of the platform's frame and a post: the guide blocks. */
  gap: 0.03,
  /** How far the posts reach above the platform at its top level. */
  headroom: 0.15,
  /** How far each post stands in from an end of the platform. */
  inset: 0.2,
} as const;

function liftModel(view: PartView, context: ModelContext): Piece[] {
  const [length, thickness, width] = view.pose.size;
  const top = thickness / 2;
  const floor = -view.pose.p[1];
  const stroke = num(view.state.strokeM, 0);
  const levelOne = top - num(view.state.fraction, 0) * stroke; // the platform's top at level 1, in the platform's frame
  const { post, gap, headroom, inset } = LIFT;
  const { rail } = BELT;
  const px = length / 2 - inset;
  const pz = width / 2 + rail.width + gap + post / 2;
  const postTop = levelOne + stroke + headroom;
  const railY = top + rail.lip - rail.height / 2;
  const pieces: Piece[] = beltBed(length, width, top, isRunning(view));
  const corners = [
    [-px, -pz],
    [px, -pz],
    [-px, pz],
    [px, pz],
  ] as const;
  corners.forEach(([x, z], k) => {
    pieces.push(...levellingLeg(`post-${k}`, x, z, postTop, floor, post));
    const blockZ = Math.sign(z) * (width / 2 + rail.width + gap / 2);
    pieces.push(piece(`guide-${k}`, box([post + 0.02, 0.1, gap], 0.003), [x, railY, blockZ], 'steel'));
  });
  for (const [side, z] of [
    ['a', -pz],
    ['b', pz],
  ] as const) {
    pieces.push(piece(`beam-${side}`, slotted(post, post, 2 * px + post, 'x'), [0, postTop + post / 2, z], 'frame'));
    pieces.push(piece(`sill-${side}`, slotted(0.04, 0.04, 2 * px - post, 'x'), [0, floor + 0.15, z], 'frame'));
  }
  const frame = { floor, postTop, sillTop: floor + 0.17, railY, railFace: width / 2 + rail.width, postX: px, postZ: pz, post };
  const hoist = context.parts ? liftHoist(view, frame) : [];
  pieces.push(...(hoist.length > 0 ? hoist : [piece('motor', box([0.18, 0.12, 0.1], 0.01), [0, postTop + post + 0.06, -pz], 'painted')]));
  pieces.push(...beltJoints(length, width, top, context.travel));
  if (context.stillMarks) pieces.push(...directionMarks(length, top + 0.002, speedOf(view), 'x', BELT.drum));
  return pieces;
}

export const CONVEYORS: ModelFamily = {
  belt: beltModel,
  roller: rollerModel,
  curved: curvedModel,
  'chain-transfer': chainModel,
  turntable: turntableModel,
  lift: liftModel,
};
