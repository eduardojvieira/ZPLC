/** The machining centre with its doors (plan-vis C6, C9 S3-05, PL-10): its enclosure, its belt, its head and clamps, and what feeds it. */
import type { PartView, Vec3 } from '../../contracts';
import type { Role } from '../look';
import { STACK_LIGHT } from './operator';
import { boxedCable, clamp01, fromView, num, sibling, steadyCable } from './palletizer';
import {
  box,
  extrusion,
  FACING,
  gearMotor,
  levellingLeg,
  piece,
  rod,
  tagPlate,
  tidy,
  type ModelBuilder,
  type ModelContext,
  type Piece,
  type Section,
} from './shared';

/** The sizes of the machining centre's housing, in metres; its length, height and width are the view's. */
export const MACHINING = {
  wall: 0.022,
  inset: 0.76, // the body's share of the view's width: neighbouring machines on adjacent lines stand apart
  roof: { thickness: 0.035, crownHeight: 0.04, mast: 0.2 }, // the mast holds the stack light over the motor of the spindle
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

/** Where the rodless cylinder of a door is: the middle of it beside the front guide, across the door at `x`. */
const liftAt = (out: 1 | -1, x: number, [, , w]: Vec3): readonly [number, number] => {
  const { barrel, barrelX, plate } = MACHINING.door;
  return [x + out * barrelX, w / 2 + 0.003 + plate + 0.001 + barrel / 2];
};

/** The switch at each end of that cylinder, and its lamp that says the door is there (PL-23): drawn by the door, whose state it is. */
function doorSwitches(id: string, out: 1 | -1, x: number, door: Vec3, lo: number, raised: number): Piece[] {
  const { barrel, travel, over } = MACHINING.door;
  const [bx, z] = liftAt(out, x, door);
  const front = z + barrel / 2;
  return (['low', 'high'] as const).flatMap((end) => {
    const [y, on] = end === 'low' ? [lo + over + 0.045, raised <= 0] : [lo + over + 0.03 + travel, raised >= 1];
    return [
      piece(`${id}-${end}-switch`, box([0.02, 0.026, 0.01], 0), [bx, y, front + 0.005], 'collar'),
      piece(`${id}-${end}-lamp`, box([0.01, 0.01, 0.004], 0), [bx, y + 0.005, front + 0.012], on ? 'lamp' : 'lampOff'),
    ];
  });
}

/** The rodless cylinder that lifts a door, on the outside of its front guide, with its valve on the body. */
function doorLift(id: string, out: 1 | -1, x: number, door: Vec3, lo: number, hi: number): Piece[] {
  const { barrel, over, lug } = MACHINING.door;
  const [, h, w] = door;
  const { inset, panel } = MACHINING;
  const low = lo + over;
  const high = lo + h + lug + 0.05;
  const [bx, z] = liftAt(out, x, door);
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
    ...boxedCable(
      'drive-feed-cable',
      [
        [gx, gy, gz],
        [gx, gy - 0.04, gz],
        [gx - 0.01, floor + 0.05, gz],
        [gx - 0.07, floor + 0.012, gz - 0.02],
      ],
      0.004,
      floor,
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
    piece('column', box([column.width, bodyH - 0.06, columnDepth], 0.004), [0, lo + (bodyH - 0.06) / 2, back + columnDepth / 2], 'housing'),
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
    ...boxedCable(
      'supply',
      [
        [px, low, pz],
        [px, floor + 0.08, pz],
        [px + 0.07, floor + 0.013, pz - 0.02],
      ],
      0.008,
      floor,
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
  const doors = (context.now ?? context.parts)!.filter((p) => p.part === 'machining-door' && p.id.startsWith(`${view.id}-`));
  const raised = Math.min(1, ...doors.map((d) => clamp01(num(d.state.fraction))));
  const busy = view.state.busy === true;
  // The clamps and the head come in as the doors close. A cycle publishes its progress at each step, so this view is looked at again too.
  const grip = busy && doors.length > 0 ? raised : 0;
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
        [length / 2 - 0.11, hi + roof.crownHeight + roof.mast + 0.012 + k * STACK_LIGHT.segment + STACK_LIGHT.cap / 2, front - 0.08],
        'collar',
      ),
    ),
    ...doors.flatMap((door) => {
      const x = fromView(view, door)[0];
      const out = x < 0 ? -1 : 1;
      const id = out < 0 ? 'in' : 'out';
      return [...doorGuides(id, out, x, door.pose.size, lo), ...doorLift(`lift-${id}`, out, x, door.pose.size, lo, hi)];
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
export const machiningCentre: ModelBuilder = (view, context) => {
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
  const stackBase = crownTop + 0.012 + roof.mast;
  out.push(
    piece('beacon-base', rod(0.034, 0.012, 'y'), [beaconX, crownTop + 0.006, beaconZ], 'collar'),
    piece('beacon-pole', rod(0.011, roof.mast, 'y'), [beaconX, crownTop + 0.012 + roof.mast / 2, beaconZ], 'steel'),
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
export const machiningDoor: ModelBuilder = (view, context) => {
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
      ...doorSwitches(
        `lift-${out < 0 ? 'in' : 'out'}`,
        out,
        0,
        view.pose.size,
        fromView(view, centre)[1] - centre.pose.size[1] / 2,
        clamp01(num(view.state.fraction)),
      ),
    ];
  }
  return [...body, piece('handle', box([0.02, h * 0.3, 0.02]), [t / 2 + 0.01, -h * 0.1, w * 0.4], 'steel')];
};
