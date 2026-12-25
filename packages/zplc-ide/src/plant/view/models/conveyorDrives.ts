/**
 * What moves the conveyors that are not a straight belt (PL-10): the cylinder that lifts the strands of a chain transfer, the motor that
 * turns a turntable with the switches that say where it stands, and the motor, bearings and name of a curved conveyor. Everything here is
 * in the frame of what stands still; the model of the part puts it back where its view has moved from.
 */
import type { PartView, Vec3 } from '../../contracts';
import { valveBlock } from './pneumatics';
import {
  AIM,
  airHose,
  box,
  cable,
  extrusion,
  FACING,
  floorBox,
  gearMotor,
  piece,
  placed,
  pneumaticCylinder,
  rod,
  slotted,
  tagPlate,
  type Piece,
  type Section,
} from './shared';

/** A plate with round ends over a chain, from the origin to `[dx, dy]`, in the plane z = 0: `r` is the radius of its ends. */
function chainCover(slot: string, from: readonly [number, number], to: readonly [number, number], r: number, thick: number): Piece {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const reach = Math.hypot(dx, dy);
  const half = Array.from({ length: 13 }, (_, i) => -Math.PI / 2 + (i / 12) * Math.PI);
  const outline: Section = [
    ...half.map((t) => [reach / 2 + r * Math.cos(t), r * Math.sin(t)] as const),
    ...half.map((t) => [-reach / 2 - r * Math.cos(t), -r * Math.sin(t)] as const),
  ];
  const turn = Math.atan2(dy, dx) / 2;
  const middle: Vec3 = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0];
  return { ...piece(slot, extrusion(outline, thick, 'z'), middle, 'painted'), q: [0, 0, Math.sin(turn), Math.cos(turn)] };
}

export interface ChainBed {
  /** Where the lift is along the bed, from its middle. */
  x: number;
  /** The bottom of the strands while they are down, and how far they rise. */
  strands: number;
  rise: number;
  /** How far up they are, 0 to 1. */
  up: number;
  /** What the signals lowered and raised say. */
  told: readonly [unknown, unknown];
  /** Where the first and the last strand are along the bed. */
  ends: readonly [number, number];
  railZ: number;
  railBottom: number;
  floor: number;
}

const LIFTER = { radius: 0.02, gap: 0.012, beam: 0.02, bridge: 0.03 } as const;

/** The lift of a chain transfer: a beam under its strands, the cylinder that raises it, and the bridge between the rails that holds it. */
export function chainLift({ x, strands, rise, up, told, ends, railZ, railBottom, floor }: ChainBed): Piece[] {
  const { radius, gap, beam, bridge } = LIFTER;
  const front = strands - beam - gap;
  const { pieces, air, length } = pneumaticCylinder('cylinder', [x, front, 0], {
    ...{ aim: '+y', radius, stroke: rise, extended: up, gap, ports: 'right', told },
  });
  const seat = front - length - 0.004;
  if (seat - bridge - floor < 0.05) return [];
  const y = seat - bridge / 2;
  const valve: Vec3 = [x + bridge / 2 + 0.018, y, -0.14];
  const hose = (end: 'rear' | 'front', to: number): Piece => {
    const [hx, hy, hz] = air[end];
    return airHose(`hose-${end}`, [
      [hx, hy, hz],
      [hx + 0.016, hy, hz - 0.008],
      [hx + 0.01, Math.max(hy, valve[1] + 0.05), -0.07],
      [valve[0], valve[1] + 0.045, valve[2] + to],
      [valve[0], valve[1] + 0.016, valve[2] + to],
    ]);
  };
  const end: Vec3 = [valve[0] + 0.05, floor + 0.013, valve[2]];
  return [
    piece(
      'lift-beam',
      box([ends[1] - ends[0] + 0.05, beam, 0.05], 0.002),
      [(ends[0] + ends[1]) / 2, strands - beam / 2 + up * rise, 0],
      'steel',
    ),
    ...pieces,
    piece('lift-bridge', slotted(bridge, bridge, 2 * railZ, 'z'), [x, y, 0], 'frame'),
    ...[-1, 1].map((side) =>
      piece(
        `lift-hanger-${side > 0 ? 'b' : 'a'}`,
        slotted(bridge, bridge, railBottom - seat, 'y'),
        [x, (railBottom + seat) / 2, side * railZ],
        'frame',
      ),
    ),
    ...valveBlock(valve),
    hose('rear', 0.02),
    hose('front', -0.012),
    airHose('supply', [
      [valve[0], valve[1] - 0.016, valve[2]],
      [valve[0], (valve[1] + floor) / 2, valve[2]],
      [valve[0] + 0.01, floor + 0.035, valve[2]],
      end,
    ]),
    ...floorBox('supply', end, floor),
  ];
}

export interface TableBase {
  /** Half the way between the rails of the base, the height of their middle, and how thick they are. */
  b: number;
  y: number;
  rail: number;
  floor: number;
}

const TABLE_MOTOR = { radius: 0.042, body: 0.1, plate: 0.008, need: 0.285 } as const;

/** Under a turntable, in the frame of its base: the motor that turns it, its cable, its name, and a lamp for each place it stops at. */
export function tableDrive(view: PartView, { b, y, rail, floor }: TableBase, angle: number): Piece[] {
  const { radius, body, plate, need } = TABLE_MOTOR;
  const under = y - rail / 2;
  const pieces: Piece[] = [];
  if (under - floor >= need) {
    const motor = gearMotor('motor', [0, under - plate - radius, 0], {
      ...{ aim: '+y', radius, body, shaft: plate + rail, turned: angle * 12 },
    });
    const [gx, gy, gz] = motor.gland;
    const end: Vec3 = [gx, floor + 0.013, gz + 0.09];
    pieces.push(
      piece('drive-plate', box([2 * b + rail, plate, 0.13], 0.001), [0, under - plate / 2, 0], 'steel'),
      ...motor.pieces,
      cable(
        'cable',
        [[gx, gy, gz], [gx, gy - 0.01, gz + 0.035], [gx, floor + 0.05, gz + 0.055], [gx, floor + 0.02, gz + 0.065], end],
        0.005,
      ),
      ...floorBox('cable', end, floor),
    );
  }
  // The box with the lamps of its three switches is beside the name, on both sides; left is to the left of who faces the way of the load.
  const lit = { left: view.signals.atLeft, centre: view.signals.atCentre, right: view.signals.atRight };
  for (const [side, k] of [
    ['front', 1],
    ['back', -1],
  ] as const) {
    const z = k * (b + rail / 2);
    pieces.push(
      // Low on the rail, or the platform over it would hide it from who stands.
      ...tagPlate(side, view.name, [k * -0.1, y - 0.036, z], FACING[side], 0.2),
      piece(`index-box-${side}`, box([0.13, 0.036, 0.02], 0.002), [k * 0.13, y, z + k * 0.01], 'housing'),
      ...(['left', 'centre', 'right'] as const).map((at, i) =>
        piece(
          `index-lamp-${at}${k > 0 ? '' : '-back'}`,
          rod(0.011, 0.006, 'z'),
          [k * (0.13 + (i - 1) * 0.038), y, z + k * 0.023],
          lit[at] === true ? 'lamp' : 'lampOff',
        ),
      ),
    );
  }
  return pieces;
}

export interface Curve {
  inner: number;
  outer: number;
  /** The surface, the radius of the end drums, how thick the frames are, and the height of their middle and of their foot. */
  top: number;
  drum: number;
  rail: number;
  railY: number;
  railBottom: number;
  /** Where the names go: an angle from +x towards -z. */
  tagAt: number;
  floor: number;
}

const CURVE_MOTOR = { radius: 0.05, drop: 0.215, inset: 0.17, need: 0.3 } as const;

/** The bearings at both ends of a curved conveyor, its name on both frames, and the motor under the end the load goes to. */
export function curveDrive(view: PartView, curve: Curve, turned: number): Piece[] {
  const { inner, outer, top, drum, rail, railY, railBottom, tagAt, floor } = curve;
  const axleY = top - drum;
  const pieces: Piece[] = [];
  // End 'a' looks along -z and 'b' along +x: the same plates, turned a quarter.
  for (const [side, r, out] of [
    ['in', inner - rail, -1],
    ['out', outer + rail, 1],
  ] as const) {
    const [plate, bearing] = [r + out * 0.003, r + out * 0.009];
    pieces.push(
      piece(`plate-a-${side}`, box([0.12, 0.1, 0.006], 0.001), [0.06, axleY, -plate], 'steel'),
      piece(`bearing-a-${side}`, rod(0.03, 0.006, 'z'), [drum, axleY, -bearing], 'collar'),
      piece(`plate-b-${side}`, box([0.006, 0.1, 0.12], 0.001), [plate, axleY, -0.06], 'steel'),
      piece(`bearing-b-${side}`, rod(0.03, 0.006, 'x'), [bearing, axleY, -drum], 'collar'),
    );
  }
  const tag = (id: 'front' | 'back', r: number, facing: number): Piece[] => {
    const at = (d: number): Vec3 => [d * Math.cos(tagAt), railY, -d * Math.sin(tagAt)];
    const out = id === 'front' ? 1 : -1;
    // On a stay: the frame is round and the plate is flat.
    return [
      { ...piece(`tag-stay-${id}`, box([0.03, 0.03, 0.012], 0), at(r + out * 0.006), 'steel'), yaw: facing },
      ...tagPlate(id, view.name, at(r + out * 0.012), facing, 0.2),
    ];
  };
  pieces.push(...tag('front', outer + rail, tagAt + Math.PI / 2), ...tag('back', inner - rail, tagAt - Math.PI / 2));
  if (top - floor < CURVE_MOTOR.need) return pieces;
  const { radius, drop, inset } = CURVE_MOTOR;
  const [y, z] = [top - drop, -(drum + inset)];
  const gearX = outer - radius - 0.02;
  const motor = gearMotor('motor', [gearX, y, z], {
    ...{ aim: '+x', radius, body: Math.max(0.12, Math.min(0.26, outer - inner - 0.3)), shaft: rail + 0.03, boxSide: 1, turned },
  });
  const [x0, x1] = [inner - rail / 2, outer + rail / 2].map((r) => Math.sqrt(Math.max(0, r * r - z * z))) as [number, number];
  const neck = railBottom - 0.008 - y;
  const [gx, gy, gz] = motor.gland;
  const end: Vec3 = [gx, floor + 0.013, gz - 0.09];
  pieces.push(
    piece('drive-plate', box([x1 - x0, 0.008, 0.11], 0.001), [(x0 + x1) / 2, railBottom - 0.004, z], 'steel'),
    piece('drive-neck', box([0.07, neck, 0.08], 0.004), [gearX, y + neck / 2, z], 'motor'),
    ...motor.pieces,
    ...placed([chainCover('chain-cover', [-z, y], [drum, axleY], drum - 0.001, 0.02)], [outer + rail + 0.023, 0, 0], AIM['+x']),
    cable('cable', [[gx, gy, gz], [gx, gy - 0.05, gz], [gx, floor + 0.05, gz], [gx, floor + 0.02, gz - 0.03], end], 0.006),
    ...floorBox('cable', end, floor),
  );
  return pieces;
}
