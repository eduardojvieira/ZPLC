/**
 * Process and items (plan-vis C7): the tank with its pipes, on/off and proportional valves, level meter and flow meter. Items are
 * drawn by the renderer's item layers, not here.
 *
 * The tank is a glass vessel inscribed in the pose box on four levelling legs, with a dished cap, an inlet pipe into the cap and
 * an outlet pipe near the bottom, each with a valve. A composed model replaces the renderer's single pose box and its liquid box, so the
 * vessel is `glass` (clear, 0.45 opacity, a steel rim at its foot) with the `liquid` column inside it, and an overflow ring of liquid
 * shows at the rim.
 *
 * With the other parts of the scene known (`context.parts`) it is the tank of a plant (PL-10): the inlet comes from a header that stands
 * behind it and the outlet goes to a drain in the floor.
 */
import type { PartView, Vec3 } from '../../contracts';
import { catalogue } from '../../core/catalogue';
import { SHADE_SHEET_M } from '../floor';
import {
  aboutZ,
  airHose,
  box,
  cable,
  FACING,
  floorBox,
  isClear,
  levellingLeg,
  piece,
  pluggedCable,
  rod,
  slotted,
  TAG,
  tagPlate,
  tagSize,
  type Axis,
  type ModelContext,
  type ModelFamily,
  type Piece,
} from './shared';

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** The scale of the level gauge: the numbers on it, as fractions of the height of the tank, and how many ticks it has. */
export const GAUGE = { labels: [0, 0.25, 0.5, 0.75, 1], ticks: 20 } as const;

/** The size of the parts of the tank, in metres. */
export const TANK = { margin: 0.03, stub: 0.25, pipe: 0.015, leg: 0.12, cap: 0.05, top: 0.1, steps: 200 } as const;

/** A config value of the tank's scene part, else the default the catalogue declares for it, else `fallback`. */
function setting<T extends string | number>(context: ModelContext, key: string, fallback: T): T {
  const set = context.scenePart?.config[key];
  if (typeof set === typeof fallback) return set as T;
  const def = catalogue.get('tank')?.config[key]?.default;
  return typeof def === typeof fallback ? (def as T) : fallback;
}

/** Where the parts of a tank are, in its own frame: what every builder below reads. */
interface Vessel {
  numeric: boolean;
  /** How full it is, 0 to 1, and the height of the liquid drawn for it. */
  fraction: number;
  column: number;
  /** The radius of the glass, and the heights of its foot and of its rim. */
  r: number;
  bottom: number;
  rim: number;
  body: number;
  /** The top of the lid, and the floor the tank stands on. */
  lid: number;
  floor: number;
  /** How far its two pipes reach along x, and the height of each. */
  end: number;
  inletY: number;
  outletY: number;
}

function vesselOf(view: PartView, context: ModelContext): Vessel {
  const { margin, stub, leg, cap, top, steps } = TANK;
  const [width, height, depth] = view.pose.size;
  const r = Math.min(width, depth) / 2 - margin;
  const base = -height / 2;
  const bottom = base + Math.min(leg, 0.2 * height);
  const rim = height / 2 - top - cap; // the cap and the room for the valves' actuators are above it
  const fraction = clamp01(typeof view.state.fraction === 'number' ? view.state.fraction : 0);
  return {
    numeric: setting<string>(context, 'variant', 'numeric') !== 'digital',
    fraction,
    // ponytail: the column is quantised to `steps`, so a changing level makes at most steps + 1 geometries, not one per frame.
    column: (Math.round(fraction * steps) / steps) * (rim - bottom),
    r,
    bottom,
    rim,
    body: rim - bottom,
    lid: rim + cap,
    floor: context.parts ? Math.min(base, -view.pose.p[1]) : base,
    end: r + stub,
    // In a plant the pipe goes in over the ring that bolts the lid down.
    inletY: rim + (context.parts ? FLANGE.top + TANK.pipe + 0.001 : cap - 0.025),
    outletY: bottom + 0.05,
  };
}

/** The glass on its legs, its lid, the liquid in it and what runs over its rim: the same alone and in a plant. */
function vesselPieces(v: Vessel, spilling: boolean): Piece[] {
  const { cap } = TANK;
  const pieces: Piece[] = [
    piece('vessel', rod(v.r, v.body, 'y'), [0, v.bottom + v.body / 2, 0], 'glass'),
    piece('cap-lower', rod(v.r, cap / 2, 'y'), [0, v.rim + cap / 4, 0], 'steel'),
    piece('cap-upper', rod(0.6 * v.r, cap / 2, 'y'), [0, v.rim + (3 * cap) / 4, 0], 'steel'),
    piece('rim-lower', rod(v.r + 0.006, cap / 2, 'y'), [0, v.bottom + cap / 4, 0], 'steel'),
    // Overflow: a thin ring at the rim, drawn only while the tank spills.
    piece('overflow', rod(v.r + 0.012, 0.01, 'y'), [0, v.rim + 0.005, 0], 'liquid', spilling),
    liquidColumn('liquid', v, 0.96 * v.r, 0, 0),
  ];
  for (const [id, sx, sz] of [
    ['a', -1, -1],
    ['b', 1, -1],
    ['c', -1, 1],
    ['d', 1, 1],
  ] as const)
    pieces.push(...levellingLeg(id, sx * LEG * v.r, sz * LEG * v.r, v.bottom, v.floor));
  return pieces;
}

/** Where the legs stand, as a share of the radius of the glass. */
const LEG = 0.65;

/** The liquid up to the level, in the tank or in the tube of its gauge; hidden when there is none. */
const liquidColumn = (slotName: string, { bottom, column }: Vessel, radius: number, x: number, z: number): Piece => {
  const height = Math.max(column, 0.001);
  return piece(slotName, rod(radius, height, 'y'), [x, bottom + height / 2, z], 'liquid', column > 0);
};

/** A straight pipe from `x0` to `x1` at height `y`, in the middle of the tank. */
const pipe = (slotName: string, x0: number, x1: number, y: number): Piece =>
  piece(slotName, rod(TANK.pipe, Math.abs(x1 - x0), 'x'), [(x0 + x1) / 2, y, 0], 'steel');

/** The two level switches of the digital tank: the config key of the height of each, and the default the core has for it. */
const SWITCHES = [
  ['low', 'lowFraction', 0.2],
  ['high', 'highFraction', 0.8],
] as const;
/** The height a level switch is at. */
const switchY = ([, key, fallback]: (typeof SWITCHES)[number], { bottom, body }: Vessel, context: ModelContext): number =>
  bottom + setting<number>(context, key, fallback) * body;
/** How far from the glass the middle of each valve and of each flow meter is, along its pipe. */
const [VALVE_AT, METER_AT] = [0.09, 0.19];

// ---------------------------------------------------------------------------------------------------------------------
// The tank alone: its pipes are stubs, with a plain valve on each
// ---------------------------------------------------------------------------------------------------------------------

/** An on/off valve (a pneumatic actuator on top) or a proportional one (a positioner box on top) on a pipe at (x, y). */
function plainValve(name: string, x: number, y: number, numeric: boolean): Piece[] {
  return [
    piece(`${name}-valve`, box([0.07, 0.07, 0.07], 0.006), [x, y, 0], 'housing'),
    piece(`${name}-stem`, rod(0.006, 0.03, 'y'), [x, y + 0.05, 0], 'steel'),
    numeric
      ? piece(`${name}-positioner`, box([0.06, 0.05, 0.045], 0.004), [x, y + 0.09, 0], 'housing')
      : piece(`${name}-actuator`, rod(0.025, 0.05, 'y'), [x, y + 0.09, 0], 'housing'),
  ];
}

/** An inline flow meter: a body on the pipe and a small display head on top. */
const plainMeter = (name: string, x: number, y: number): Piece[] => [
  piece(`${name}-meter`, box([0.06, 0.06, 0.06], 0.006), [x, y, 0], 'housing'),
  piece(`${name}-meter-head`, box([0.04, 0.03, 0.04], 0.004), [x, y + 0.045, 0], 'painted'),
];

function plainFittings(v: Vessel, context: ModelContext): Piece[] {
  const { r, bottom, body, lid, end, inletY, outletY, numeric } = v;
  const pieces: Piece[] = [
    ...[0.25, 0.5, 0.75, 1].map((f) =>
      piece(`mark-${f * 100}`, box([f === 1 ? 0.16 : 0.1, 0.006, 0.006], 0.001), [0, bottom + f * body, r + 0.004], 'mark'),
    ),
    pipe('inlet-pipe', -end, -0.3 * r, inletY),
    pipe('outlet-pipe', r - 0.01, end, outletY),
    ...plainValve('inlet', -(r + VALVE_AT), inletY, numeric),
    ...plainValve('outlet', r + VALVE_AT, outletY, numeric),
  ];
  if (numeric) {
    pieces.push(
      piece('transmitter', rod(0.02, 0.06, 'y'), [0, lid + 0.03, 0], 'housing'),
      piece('transmitter-head', box([0.06, 0.03, 0.06], 0.004), [0, lid + 0.075, 0], 'painted'),
      ...plainMeter('inlet', -(r + METER_AT), inletY),
      ...plainMeter('outlet', r + METER_AT, outletY),
    );
  } else {
    // The switches sit on the back (-z) wall at the heights of the core's levelLow and levelHigh, as fractions of the vessel.
    for (const s of SWITCHES)
      pieces.push(piece(`level-switch-${s[0]}`, box([0.05, 0.05, 0.04], 0.004), [0, switchY(s, v, context), -(r + 0.009)], 'housing'));
  }
  return pieces;
}

// ---------------------------------------------------------------------------------------------------------------------
// The tank of a plant: where its liquid comes from and where it goes (PL-10)
// ---------------------------------------------------------------------------------------------------------------------

/** The ring that bolts the lid to the vessel: how far it stands out of the glass, and how high over the rim its top is. */
const FLANGE = { out: 0.014, thick: 0.009, top: 0.02, bolts: 8 } as const;
/** How far from the corner a bend of the tank's pipes starts. */
const BEND = 0.035;
/**
 * The header behind the tank: its radius, how far behind the glass it is, how far it runs past the branch, its own bend, its post with
 * the plate under it, and how far in from the ends of the tank's pipes its post and its riser stand.
 */
const HEADER = { radius: 0.02, back: 0.075, past: 0.05, bend: 0.045, post: 0.03, foot: 0.055, postAt: 0.075, riserAt: 0.03 } as const;
/** The gully in the floor under the outlet: its side, its height, the grate, and how high over the floor the pipe ends. */
const DRAIN = { side: 0.13, height: 0.008, well: 0.05, bars: 4, gap: 0.08 } as const;

const headerZ = ({ r }: Vessel): number => -(r + HEADER.back);
const postX = ({ end }: Vessel): number => -end + HEADER.postAt;
/** How high over the floor the outlet ends: lower where a small tank leaves less room. */
const mouthOf = ({ outletY, floor }: Vessel): number => Math.min(DRAIN.gap, 0.6 * (outletY - BEND - floor));

/** A quarter bend of pipe from `from` to `to`, round the corner `corner`. */
function elbow(slotName: string, from: Vec3, corner: Vec3, to: Vec3, radius: number): Piece {
  const k = 1 - Math.SQRT1_2; // the middle of a quarter circle
  const middle = corner.map((c, i) => c + (from[i]! - c + (to[i]! - c)) * k) as unknown as Vec3;
  return cable(slotName, [from, middle, to], radius, 'steel');
}

/** A collar where two lengths of pipe meet, or the plate that closes one. */
const collar = (slotName: string, at: Vec3, axis: Axis, radius: number, length = 0.008): Piece =>
  piece(slotName, { kind: 'cylinder', radius, length, axis, sides: 16 }, at, 'steel');

/** The ring of bolts that holds the lid. */
function lidBolts({ r, rim }: Vessel): Piece[] {
  const { out, thick, top, bolts } = FLANGE;
  return [
    piece('flange', rod(r + out, thick, 'y'), [0, rim + top - thick / 2, 0], 'steel'),
    ...Array.from({ length: bolts }, (_, k) => {
      const a = ((k + 0.5) / bolts) * 2 * Math.PI;
      const at: Vec3 = [(r + out / 2) * Math.cos(a), rim + top + 0.002, (r + out / 2) * Math.sin(a)];
      return piece(`flange-bolt-${k}`, { kind: 'cylinder', radius: 0.005, length: 0.006, axis: 'y', sides: 6 }, at, 'steel');
    }),
  ];
}

/** Whether there is room behind the tank for the header, and beside it for the drain. */
function roomFor(view: PartView, parts: readonly PartView[], v: Vessel): { header: boolean; drain: boolean } {
  const z = headerZ(v);
  const x = v.end + HEADER.past + 0.02;
  const half = DRAIN.side / 2;
  return {
    header: isClear(view, parts, [-x, v.floor + 0.001, z - 0.03], [x, v.inletY + 0.03, z + 0.03]),
    drain: isClear(view, parts, [v.r, v.floor + 0.001, -half], [v.end + half, v.outletY + 0.03, half]),
  };
}

/**
 * The header: a wide pipe that comes up out of the floor behind the tank on its right, runs behind it on a post, and ends in a blind
 * flange just past the branch to the tank.
 */
function header(v: Vessel): Piece[] {
  const { end, inletY, floor } = v;
  const { radius, past, bend, post, foot, riserAt } = HEADER;
  const z = headerZ(v);
  const [left, right] = [-end - past, end - riserAt];
  const run = right - bend - left;
  const under = inletY - radius;
  return [
    piece('header-run', rod(radius, run, 'x'), [left + run / 2, inletY, z], 'steel'),
    collar('header-blind', [left, inletY, z], 'x', radius + 0.01, 0.01),
    collar('header-tee', [-end, inletY, z], 'x', radius + 0.004, 0.05),
    elbow('header-bend', [right - bend, inletY, z], [right, inletY, z], [right, inletY - bend, z], radius),
    collar('header-ring-a', [right - bend, inletY, z], 'x', radius + 0.004),
    collar('header-ring-b', [right, inletY - bend, z], 'y', radius + 0.004),
    piece('header-riser', rod(radius, inletY - bend - floor, 'y'), [right, (inletY - bend + floor) / 2, z], 'steel'),
    collar('header-floor', [right, floor + 0.004, z], 'y', radius + 0.01),
    piece('header-post', slotted(post, post, under - floor - 0.012, 'y'), [postX(v), (under + floor) / 2, z], 'frame'),
    piece('header-foot', box([foot, 0.006, foot], 0), [postX(v), floor + 0.003, z], 'steel'),
    piece('header-saddle', box([post, 0.008, post + 0.012], 0), [postX(v), under - 0.003, z], 'steel'),
  ];
}

/** The branch from the header to the inlet; where there is no header, the plate that closes the pipe. */
function inletLine(v: Vessel, hasHeader: boolean): Piece[] {
  const { r, end, inletY } = v;
  const z = headerZ(v);
  const straight = pipe('inlet-pipe', -end + BEND, -0.3 * r, inletY);
  if (!hasHeader) return [straight, collar('inlet-blind', [-end + BEND, inletY, 0], 'x', TANK.pipe + 0.012, 0.01)];
  return [
    straight,
    piece('inlet-branch', rod(TANK.pipe, -z - BEND, 'z'), [-end, inletY, (z - BEND) / 2], 'steel'),
    elbow('inlet-bend', [-end, inletY, -BEND], [-end, inletY, 0], [-end + BEND, inletY, 0], TANK.pipe),
    collar('inlet-ring-a', [-end, inletY, -BEND], 'z', TANK.pipe + 0.004),
    collar('inlet-ring-b', [-end + BEND, inletY, 0], 'x', TANK.pipe + 0.004),
  ];
}

/** The pipe of the outlet on its stay, down to the gully in the floor; where there is no room for that, the plate that closes the pipe. */
function outletLine(v: Vessel, hasDrain: boolean): Piece[] {
  const { r, end, outletY, floor } = v;
  const stay = r + 0.146; // between the valve and the flow meter
  const under = outletY - TANK.pipe;
  const pieces = [
    pipe('outlet-pipe', r - 0.01, end - BEND, outletY),
    piece('outlet-stay', rod(0.008, under - floor, 'y'), [stay, (under + floor) / 2, 0], 'steel'),
    collar('outlet-stay-foot', [stay, floor + 0.003, 0], 'y', 0.024, 0.006),
  ];
  if (!hasDrain) return [...pieces, collar('outlet-blind', [end - BEND, outletY, 0], 'x', TANK.pipe + 0.012, 0.01)];
  const { side, height, well, bars } = DRAIN;
  const gap = mouthOf(v);
  const drop = outletY - BEND - (floor + gap);
  return [
    ...pieces,
    elbow('outlet-bend', [end - BEND, outletY, 0], [end, outletY, 0], [end, outletY - BEND, 0], TANK.pipe),
    collar('outlet-ring', [end - BEND, outletY, 0], 'x', TANK.pipe + 0.004),
    piece('outlet-drop', rod(TANK.pipe, drop, 'y'), [end, floor + gap + drop / 2, 0], 'steel'),
    collar('outlet-mouth', [end, floor + gap + 0.004, 0], 'y', TANK.pipe + 0.004),
    piece('drain-frame', box([side, height, side], 0), [end, floor + height / 2, 0], 'steel'),
    piece('drain-well', rod(well, 0.002, 'y'), [end, floor + height, 0], 'lens'),
    ...Array.from({ length: bars }, (_, k) => {
      const x = (((k + 0.5) / bars) * 2 - 1) * well;
      const length = 2 * Math.sqrt(well * well - x * x);
      return piece(`drain-bar-${k}`, box([0.005, 0.003, length], 0), [end + x, floor + height + 0.002, 0], 'steel');
    }),
  ];
}

// ---------------------------------------------------------------------------------------------------------------------
// The valves: a ball valve under a pneumatic actuator, with the bar on top that says where it stands (PL-23)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A valve: its body and its flanges, the actuator (`at` is the height of its middle over the pipe) with its two end caps, and the disc on
 * top with the bar, which is longer than the disc and the actuator are wide: its ends stand out to the sides when the valve is shut.
 */
const VALVE = {
  body: { radius: 0.028, length: 0.06 },
  flange: { radius: 0.034, thick: 0.007 },
  actuator: { size: [0.104, 0.036, 0.05], at: 0.054, cap: 0.008 },
  disc: { radius: 0.03, thick: 0.006 },
  bar: [0.16, 0.025, 0.02],
} as const;
/** Under this level there is no pressure in the outlet, and what runs out says nothing about its valve. */
const NO_HEAD_M = 0.01;

type Line = 'inlet' | 'outlet';
/** How far a valve is open (0 to 1) and what the program tells it (0 to 1); null for what nobody publishes. */
interface ValveState {
  open: number | null;
  told: number | null;
}

/**
 * The state of the two valves. The core publishes no position, so a proportional valve stands where its flow says it does, and an on/off
 * one where the level says (tankWatch.ts): one that sticks is seen to stick. What the program tells it is on its lamp and nowhere else.
 */
function valvesOf(view: PartView, context: ModelContext, v: Vessel): Record<Line, ValveState> {
  const signal = (key: string) => view.signals[`${view.name}.${key}`];
  const told = (key: string): number | null => {
    const value = signal(key);
    return typeof value === 'boolean' ? Number(value) : typeof value === 'number' ? clamp01(value / 100) : null;
  };
  const by = (flow: string, most: number, command: string, seen: unknown): ValveState => {
    const value = signal(flow);
    const tells = v.numeric && typeof value === 'number' && most > 0;
    return { open: tells ? clamp01(value / most) : typeof seen === 'number' ? seen : null, told: told(command) };
  };
  const level = typeof view.state.level === 'number' ? view.state.level : 0;
  return {
    inlet: by('flowIn', setting<number>(context, 'inletMaxLps', 20), 'fill', view.state.inletOpen),
    outlet: by(
      'flowOut',
      level > NO_HEAD_M ? setting<number>(context, 'outletCoef', 12) * Math.sqrt(level) : 0,
      'drain',
      view.state.outletOpen,
    ),
  };
}

const valveX = (id: Line, { r }: Vessel): number => (id === 'inlet' ? -1 : 1) * (r + VALVE_AT);
const pipeY = (id: Line, v: Vessel): number => (id === 'inlet' ? v.inletY : v.outletY);

/**
 * A ball valve on the pipe of the inlet or of the outlet. The bar on its actuator lies along the pipe when it is open and across it when it
 * is shut, as on every quarter-turn valve; with no word of where it stands there is no bar. An on/off actuator has a pilot valve on its
 * front, whose lamp says that the program drives it; a proportional one has a positioner there.
 */
function valve(id: Line, v: Vessel, state: ValveState): Piece[] {
  const { body, flange, actuator, disc, bar } = VALVE;
  const [x, y] = [valveX(id, v), pipeY(id, v)];
  const [length, height, depth] = actuator.size;
  const middle = y + actuator.at;
  const [top, front] = [middle + height / 2, depth / 2];
  const pieces: Piece[] = [
    collar(`${id}-valve`, [x, y, 0], 'x', body.radius, body.length),
    ...[-1, 1].map((k) =>
      collar(`${id}-valve-flange-${k}`, [x + (k * (body.length + flange.thick)) / 2, y, 0], 'x', flange.radius, flange.thick),
    ),
    piece(`${id}-yoke`, box([0.03, 0.016, 0.024], 0), [x, y + body.radius + 0.002, 0], 'steel'),
    piece(`${id}-actuator`, box(actuator.size, 0.005), [x, middle, 0], 'motor'),
    ...[-1, 1].map((k) =>
      piece(
        `${id}-actuator-cap-${k}`,
        box([actuator.cap, height + 0.003, depth + 0.004], 0),
        [x + (k * (length + actuator.cap)) / 2, middle, 0],
        'collar',
      ),
    ),
    piece(`${id}-disc`, rod(disc.radius, disc.thick, 'y'), [x, top + disc.thick / 2, 0], 'collar'),
    // The square of the stem, a millimetre through the bar: the valve is as tall with the bar as without it.
    piece(`${id}-stem`, box([0.012, bar[1] + 0.001, 0.012], 0), [x, top + disc.thick + (bar[1] + 0.001) / 2, 0], 'steel'),
  ];
  if (v.numeric)
    pieces.push(
      piece(`${id}-positioner`, box([0.05, 0.032, 0.028], 0.004), [x, middle, front + 0.014], 'housing'),
      piece(`${id}-positioner-dial`, rod(0.011, 0.003, 'z'), [x, middle, front + 0.029], 'plate'),
    );
  else {
    pieces.push(piece(`${id}-solenoid`, box([0.034, 0.03, 0.024], 0.003), [x, middle, front + 0.012], 'collar'));
    if (state.told !== null)
      pieces.push(
        piece(`${id}-lamp`, box([0.014, 0.01, 0.003], 0), [x, middle + 0.008, front + 0.025], state.told > 0 ? 'lamp' : 'lampOff'),
      );
  }
  if (state.open !== null) {
    const turn = ((1 - state.open) * Math.PI) / 2;
    const at: Vec3 = [x, top + disc.thick + bar[1] / 2, 0];
    pieces.push({ ...piece(`${id}-bar`, box(bar, 0.003), at, 'safety'), q: [0, Math.sin(turn / 2), 0, Math.cos(turn / 2)] });
  }
  return pieces;
}

/** The liquid that runs: from the inlet down into the tank, and from the outlet into the drain. Each keeps its shape. */
function streams(view: PartView, v: Vessel, hasDrain: boolean): Piece[] {
  const { r, rim, bottom, body, end, floor, fraction } = v;
  const runs = (flow: string, seen: unknown): boolean => {
    const value = view.signals[`${view.name}.${flow}`];
    return v.numeric && typeof value === 'number' ? value > 0.05 : seen === true;
  };
  // Down to the bottom at any level: in the liquid it is not seen. On the left, where the scale of the gauge does not hide it.
  const spout: Vec3 = [-0.47 * r, (rim + bottom) / 2, 0.42 * r];
  const pieces = [piece('inlet-stream', rod(0.008, body, 'y'), spout, 'liquid', runs('flowIn', view.state.inletRuns))];
  if (hasDrain) {
    const { height } = DRAIN;
    const gap = mouthOf(v);
    const draining = fraction > 0 && runs('flowOut', view.state.outletRuns);
    pieces.push(
      piece('outlet-stream', rod(0.013, gap - height, 'y'), [end, floor + (gap + height) / 2, 0], 'liquid', draining),
      piece('outlet-pool', rod(0.06, 0.004, 'y'), [end, floor + height + 0.003, 0], 'liquid', draining), // over the grate
    );
  }
  return pieces;
}

// ---------------------------------------------------------------------------------------------------------------------
// The level gauge: a glass tube joined to the tank at its foot and at its lid, before a scale in metres (PL-23)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Its tube: how far to the right of the middle of the tank at most, how far before the front of the glass; the plate of its scale, which
 * reaches from `left` to `right` of the tube; its numbers and its ring.
 */
const SIGHT = {
  side: 0.06,
  out: 0.036,
  tube: 0.008,
  fitting: 0.0095,
  plate: { out: 0.02, thick: 0.003, left: 0.018, right: 0.078 },
  number: 0.012,
  ring: { radius: 0.0115, height: 0.007 },
} as const;

/** How far apart the characters of a display or of a scale are, and the room of the point, for capitals of 1. */
const [CELL, POINT] = [0.98, 0.42];

/**
 * A number in the characters of the engraved plates, its right end at `at`, read from the front. Each place has a slot for each character
 * it has shown, so a number that changes only shows other pieces, and no shape is made again.
 */
function digits(id: string, text: string, at: Vec3, capital: number): Piece[] {
  let right = at[0];
  return [...text].reverse().map((c, place) => {
    const width = (c === '.' ? POINT : CELL) * capital;
    right -= width;
    const x = right + width / 2;
    return c === '.'
      ? piece(`${id}-digit-${place}-point`, box([0.16 * capital, 0.16 * capital, 0.0004], 0), [x, at[1] - 0.42 * capital, at[2]], 'ink')
      : piece(`${id}-digit-${place}-${c}`, { kind: 'text', text: c, height: capital }, [x, at[1], at[2]], 'ink');
  });
}

/** The gauge: the liquid stands in its tube as high as in the tank, and a ring round the tube marks the exact level on the scale. */
function gauge(view: PartView, v: Vessel): Piece[] {
  const { r, bottom, rim, body, fraction } = v;
  const { plate, ring } = SIGHT;
  const x = Math.min(LEG * r - 0.029, SIGHT.side); // clear of the legs
  const z = r + SIGHT.out;
  const back = r + plate.out;
  const face = back + plate.thick / 2;
  const height = typeof view.state.heightM === 'number' ? view.state.heightM : view.pose.size[1];
  const [low, high] = [bottom - 0.009, rim + 0.022];
  const stay = (r + 0.006) * 0.9;
  const [under, over] = [bottom - 0.016, rim + 0.034];
  const nipple = (end: string, y: number, from: number): Piece =>
    piece(`gauge-nipple-${end}`, rod(0.005, z - from, 'z'), [x, y, (z + from) / 2], 'steel');
  return [
    piece('gauge-tube', rod(SIGHT.tube, body + 0.012, 'y'), [x, (bottom + rim) / 2, z], 'glass'),
    liquidColumn('gauge-liquid', v, SIGHT.tube - 0.0018, x, z),
    collar('gauge-foot', [x, bottom - 0.015, z], 'y', SIGHT.fitting, 0.022),
    collar('gauge-head', [x, rim + 0.023, z], 'y', SIGHT.fitting, 0.038),
    nipple('low', under, 0.3 * r),
    collar('gauge-boss', [x, bottom - 0.011, 0.3 * r], 'y', 0.008, 0.022),
    nipple('high', over, 0.4 * r),
    piece('gauge-bracket-low', box([0.02, 0.008, back - stay], 0), [x + 0.02, bottom + 0.012, (back + stay) / 2], 'steel'),
    piece('gauge-bracket-high', box([0.02, 0.007, back - stay], 0), [x + 0.02, rim + 0.0155, (back + stay) / 2], 'steel'),
    piece(
      'gauge-scale',
      box([plate.left + plate.right, high - low, plate.thick], 0),
      [x + (plate.right - plate.left) / 2, (low + high) / 2, back],
      'plate',
    ),
    ...Array.from({ length: GAUGE.ticks + 1 }, (_, k) => {
      const long = k % (GAUGE.ticks / (GAUGE.labels.length - 1)) === 0;
      const [length, thick] = long ? [0.012, 0.002] : [0.007, 0.0012];
      return piece(
        `gauge-tick-${k}`,
        box([length, thick, 0.0006], 0),
        [x + 0.0125 + length / 2, bottom + (k / GAUGE.ticks) * body, face + 0.0003],
        'ink',
      );
    }),
    ...GAUGE.labels.flatMap((f, k) =>
      digits(`gauge-number-${k}`, (f * height).toFixed(2), [x + plate.right - 0.003, bottom + f * body, face + 0.0006], SIGHT.number),
    ),
    piece('gauge-ring', rod(ring.radius, ring.height, 'y'), [x, bottom + fraction * body, z], 'safety'),
  ];
}

// ---------------------------------------------------------------------------------------------------------------------
// The instruments: what the program reads, on the device that gives it (PL-22, PL-23)
// ---------------------------------------------------------------------------------------------------------------------

/** The head of an instrument and its display: the sizes of both, and the height of its characters. */
const TRANSMITTER = { head: [0.082, 0.056, 0.046], display: [0.068, 0.03], capital: 0.016, up: 0.06 } as const;
const METER = { head: [0.062, 0.042, 0.036], display: [0.054, 0.026], capital: 0.014, up: 0.052 } as const;

/** A pale display on the front of a head whose middle is at `at`, with the number the program reads, if it reads one. */
function display(id: string, at: Vec3, kind: typeof TRANSMITTER | typeof METER, value: unknown, decimals: number, room = 0.003): Piece[] {
  const [width, height] = kind.display;
  const front = at[2] + kind.head[2] / 2;
  const text = typeof value === 'number' ? value.toFixed(decimals) : '';
  return [
    piece(`${id}-display`, box([width, height, 0.002], 0), [at[0], at[1], front + 0.001], 'plate'),
    ...digits(id, text, [at[0] + width / 2 - room, at[1], front + 0.0026], kind.capital),
  ];
}

/** The level transmitter on the lid: its display has the level the program reads, so a sensor that sticks is seen beside the gauge. */
function transmitter(view: PartView, { lid }: Vessel): Piece[] {
  const { head, up, display: lcd } = TRANSMITTER;
  const at: Vec3 = [0, lid + up, 0];
  return [
    piece('transmitter-neck', rod(0.014, up - head[1] / 2 + 0.004, 'y'), [0, lid + (up - head[1] / 2) / 2, 0], 'steel'),
    piece('transmitter-head', box(head, 0.006), at, 'motor'),
    ...display('transmitter', at, TRANSMITTER, view.signals[`${view.name}.level`], 2, 0.013),
    piece(
      'transmitter-unit',
      { kind: 'text', text: 'm', height: 0.011 },
      [lcd[0] / 2 - 0.007, at[1] - 0.0025, head[2] / 2 + 0.0026],
      'ink',
    ),
  ];
}

/** A flow meter in the pipe, with the flow the program reads on its head. */
function meter(id: Line, view: PartView, v: Vessel): Piece[] {
  const [x, y] = [(id === 'inlet' ? -1 : 1) * (v.r + METER_AT), pipeY(id, v)];
  const { head, up } = METER;
  const under = up - head[1] / 2;
  return [
    piece(`${id}-meter`, rod(0.022, 0.028, 'x'), [x, y, 0], 'motor'),
    ...[-1, 1].map((k) => collar(`${id}-meter-flange-${k}`, [x + k * 0.017, y, 0], 'x', 0.026, 0.006)),
    piece(`${id}-meter-neck`, rod(0.008, under - 0.016, 'y'), [x, y + (under + 0.02) / 2, 0], 'steel'),
    piece(`${id}-meter-head`, box(head, 0.004), [x, y + up, 0], 'motor'),
    ...display(`${id}-meter`, [x, y + up, 0], METER, view.signals[`${view.name}.${id === 'inlet' ? 'flowIn' : 'flowOut'}`], 1),
  ];
}

/**
 * The two float switches of the digital tank, in the left wall at the heights of the core's levels: the float hangs until the liquid lifts
 * it, and the lamp on the head is the signal the program reads. The low one gives its signal while its float hangs, the high one when its
 * float is up.
 */
function levelSwitches(view: PartView, context: ModelContext, v: Vessel): Piece[] {
  const { r } = v;
  return SWITCHES.flatMap((s) => {
    const [id, y] = [s[0], switchY(s, v, context)];
    const on = view.signals[`${view.name}.${id === 'low' ? 'levelLow' : 'levelHigh'}`] === true;
    const up = on === (id === 'high');
    const pivot = -r + 0.014;
    const angle = up ? 0 : -Math.PI / 4;
    const reach = 0.018; // from the pivot to the middle of the float
    return [
      collar(`level-boss-${id}`, [-r - 0.006, y, 0], 'x', 0.014, 0.018),
      piece(`level-head-${id}`, box([0.046, 0.044, 0.04], 0.004), [-r - 0.036, y, 0], 'motor'),
      piece(`level-lamp-${id}`, box([0.018, 0.012, 0.004], 0), [-r - 0.036, y + 0.008, 0.021], on ? 'lamp' : 'lampOff'),
      piece(`level-arm-${id}`, rod(0.003, 0.018, 'x'), [pivot - 0.009, y, 0], 'steel'),
      {
        ...piece(`level-float-${id}`, rod(0.009, 0.028, 'x'), [pivot + reach * Math.cos(angle), y + reach * Math.sin(angle), 0], 'collar'),
        q: aboutZ(angle),
      },
    ];
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The cables and the air (PL-10): what is up goes to a junction box on the post of the header, what is down into the floor
// ---------------------------------------------------------------------------------------------------------------------

/** The junction box: its size at most, how high up the post it is, and how far apart its cable glands are. */
const JUNCTION = { size: [0.09, 0.12, 0.045], up: 0.55, pitch: 0.02, gland: 0.014 } as const;

/** Where the junction box is: its middle, its height, and the last points of a cable that goes into it from above or from below. */
function junctionOf(v: Vessel) {
  const [, tallest, depth] = JUNCTION.size;
  const rise = v.inletY - v.floor;
  const height = Math.min(tallest, 0.25 * rise);
  const at: Vec3 = [postX(v), v.floor + JUNCTION.up * rise, headerZ(v) + (HEADER.post + depth) / 2];
  const into = (x: number, up: 1 | -1): Vec3[] => [0.05, 0.012].map((d): Vec3 => [x, at[1] + up * (height / 2 + d), at[2]]);
  const top = (gland: number) => at[0] + (gland - 1.5) * JUNCTION.pitch;
  const under = at[0] + 0.03;
  return { at, height, top, under, above: (gland: number) => into(top(gland), 1), below: () => into(under, -1) };
}

/** The junction box on the post, a gland for each cable, and the conduit that takes them all down into the floor. */
function junctionBox(v: Vessel, glands: readonly number[]): Piece[] {
  const [width, , depth] = JUNCTION.size;
  const { at, height, top, under } = junctionOf(v);
  const gland = (id: string, x: number, up: 1 | -1): Piece =>
    piece(`junction-gland-${id}`, rod(0.007, JUNCTION.gland, 'y'), [x, at[1] + (up * (height + JUNCTION.gland)) / 2, at[2]], 'collar');
  const conduit = at[1] - height / 2 - v.floor;
  return [
    piece('junction-box', box([width, height, depth], 0.005), at, 'housing'),
    piece('junction-lid', box([width - 0.012, height - 0.012, 0.004], 0), [at[0], at[1], at[2] + depth / 2 + 0.001], 'plate'),
    piece('junction-conduit', rod(0.009, conduit, 'y'), [at[0] - 0.02, v.floor + conduit / 2, at[2]], 'steel'),
    ...glands.map((k) => gland(String(k), top(k), 1)),
    ...(v.numeric ? [] : [gland('low', under, -1)]),
  ];
}

/** The last points of a cable or a hose that comes down at (x, z), into its box on the floor right under the pipe. */
const intoBox = (x: number, z: number, floor: number): Vec3[] => [
  [x, floor + 0.07, z],
  [x, floor + 0.02, z + Math.sign(z) * 0.03],
];

/** The air of an actuator starts behind it, and its cable under what drives it: where each does, and the fitting of the air. */
function valveEnds(id: Line, v: Vessel): { cable: Vec3; air: Vec3; port: Piece } {
  const [x, middle] = [valveX(id, v) + (id === 'inlet' ? 0.02 : -0.02), pipeY(id, v) + VALVE.actuator.at];
  const half = VALVE.actuator.size[2] / 2;
  return {
    cable: [valveX(id, v), middle - (v.numeric ? 0.016 : 0.015), half + (v.numeric ? 0.014 : 0.012)],
    air: [x, middle, -half - 0.01],
    port: piece(`${id}-port`, rod(0.006, 0.012, 'z'), [x, middle, -half - 0.005], 'steel'),
  };
}

/** The lines of what is up on the tank, to the junction box and the air tap on the post of the header. */
function upperLines(v: Vessel, context: ModelContext): Piece[] {
  const { r, inletY, lid } = v;
  const junction = junctionOf(v);
  const [x, near] = [valveX('inlet', v), headerZ(v) + 0.045]; // just before the header
  const { cable: pilot, air, port } = valveEnds('inlet', v);
  const tap: Vec3 = [postX(v) + HEADER.post / 2 + 0.006, inletY - 0.07, headerZ(v)];
  const pieces = [
    ...junctionBox(v, v.numeric ? [1, 2, 3] : [2, 3]),
    ...pluggedCable('inlet-cable', pilot, '-y', [[x - 0.01, inletY - 0.06, 0.02], [x - 0.035, inletY - 0.15, -0.06], ...junction.above(3)]),
    port,
    airHose('inlet-hose', [
      air,
      [air[0], air[1], air[2] - 0.03],
      [air[0] - 0.015, tap[1] + 0.03, near + 0.02],
      [tap[0] + 0.025, tap[1] - 0.01, tap[2]],
      tap,
    ]),
    piece('header-air', rod(0.007, 0.014, 'x'), tap, 'steel'),
  ];
  if (!v.numeric) {
    const head = -r - 0.059;
    const [low, high] = SWITCHES.map((s) => switchY(s, v, context)) as [number, number];
    return [
      ...pieces,
      ...pluggedCable('level-high-cable', [head, high, 0], '-x', [[head - 0.055, high - 0.02, -0.03], ...junction.above(2)]),
      ...pluggedCable('level-low-cable', [head, low, 0], '-x', [[head - 0.055, low + 0.01, -0.04], ...junction.below()]),
    ];
  }
  const meterX = -(r + METER_AT);
  return [
    ...pieces,
    ...pluggedCable('inlet-meter-cable', [meterX, inletY + METER.up, -METER.head[2] / 2], '-z', [
      [meterX, inletY + 0.01, -r + 0.01],
      [meterX, inletY - 0.09, near + 0.015],
      ...junction.above(1),
    ]),
    ...pluggedCable('transmitter-cable', [0, lid + TRANSMITTER.up, -TRANSMITTER.head[2] / 2], '-z', [
      [0.3 * x, inletY + 0.06, -r - 0.01],
      [0.6 * x, inletY + 0.03, near],
      [x - 0.02, inletY - 0.07, near],
      ...junction.above(2),
    ]),
  ];
}

/** The lines of what is down on the outlet, into the floor. */
function lowerLines(v: Vessel): Piece[] {
  const { r, outletY, floor } = v;
  const x = valveX('outlet', v);
  const { cable: pilot, air, port } = valveEnds('outlet', v);
  const behind = -0.085; // clear of the drain
  const [front, back, meterX] = [intoBox(x, 0.08, floor), intoBox(air[0], behind, floor), r + METER_AT];
  const pieces = [
    ...pluggedCable('outlet-cable', pilot, '-y', [[x, outletY - 0.03, 0.055], ...front]),
    ...floorBox('outlet-cable', front.at(-1)!, floor),
    port,
    airHose('outlet-hose', [air, [air[0], air[1], air[2] - 0.03], [air[0], outletY - 0.02, behind], ...back]),
    ...floorBox('outlet-hose', back.at(-1)!, floor),
  ];
  if (!v.numeric) return pieces;
  const meter = intoBox(air[0] + 0.0765, behind, floor); // its box is beside the one of the air, clear of the drain and the header
  return [
    ...pieces,
    ...pluggedCable('outlet-meter-cable', [meterX, outletY + METER.up, -METER.head[2] / 2], '-z', [
      [meterX, outletY - 0.02, behind],
      ...meter,
    ]),
    ...floorBox('outlet-meter-cable', meter.at(-1)!, floor),
  ];
}

/**
 * The plate with the name of the tank, on the front legs and on the back ones, each pair with a rail between (PL-20). The front one is
 * on the left leg and stands on an arm before the foot of the gauge, which hides it from no side.
 */
function namePlates(view: PartView, { r, bottom, floor }: Vessel): Piece[] {
  const room = bottom - floor;
  const down = Math.min(0.052, 0.5 * room);
  const natural = tagSize(view.name);
  // Low legs leave room for a smaller plate.
  const widest = (natural.width - 2 * TAG.border) * Math.min(1, room / TANK.leg);
  return (['front', 'back'] as const).flatMap((side) => {
    const out = side === 'front' ? 1 : -1;
    const rail = LEG * r + 0.02;
    const brace = piece(`brace-${side}`, slotted(0.03, 0.03, 2 * LEG * r - 0.04, 'x'), [0, bottom - down, out * (rail - 0.015)], 'frame');
    if (side === 'back') return [brace, ...tagPlate(side, view.name, [0, bottom - down, -rail], FACING.back, widest)];
    const before = r + SIGHT.out + SIGHT.fitting + 0.004;
    const depth = before - rail;
    return [
      brace,
      piece('brace-stay', box([0.03, 0.016, depth], 0), [-LEG * r + 0.045, bottom - down, rail + depth / 2], 'steel'),
      ...tagPlate(side, view.name, [-LEG * r - 0.012, bottom - down, before], FACING.front, widest),
    ];
  });
}

/** What a tank that is too full loses: down the glass and into a pool on the floor. The ring at its rim is `overflow`. */
function spill({ r, bottom, rim, body, floor }: Vessel, spilling: boolean): Piece[] {
  return [
    ...[20, 100, 160, 215, 260, 320].map((degrees, k) => {
      const a = (degrees * Math.PI) / 180;
      const at: Vec3 = [(r + 0.004) * Math.cos(a), (rim + bottom) / 2, (r + 0.004) * Math.sin(a)];
      return piece(`overflow-run-${k}`, rod(0.006, body, 'y'), at, 'liquid', spilling);
    }),
    // To the front and wide enough to be seen past the feet, and over the sheet that shades the floor: under it, it was not seen.
    puddle('overflow-pool', r + 0.15, [0, floor, 0.1], spilling),
  ];
}

/** Water that lies on the floor, over what is painted on it. */
const puddle = (slotName: string, radius: number, [x, floor, z]: Vec3, visible: boolean): Piece =>
  piece(slotName, rod(radius, 0.003, 'y'), [x, floor + SHADE_SHEET_M + 0.0025, z], 'liquid', visible);

/** What a tank with a leak loses: a thread of water from the joint of its bottom, and a small pool under it. */
function leak({ r, bottom, floor }: Vessel, leaking: boolean): Piece[] {
  const [x, z] = [0.35 * r, 0.8 * r]; // in front, between the feet
  const drop = bottom - floor;
  return [
    piece('leak-run', rod(0.0045, drop, 'y'), [x, floor + drop / 2, z], 'liquid', leaking),
    puddle('leak-pool', 0.09, [x, floor, z + 0.03], leaking),
  ];
}

function plantFittings(view: PartView, context: ModelContext, v: Vessel): Piece[] {
  const room = roomFor(view, context.parts ?? [], v);
  const valves = valvesOf(view, context, v);
  return [
    ...lidBolts(v),
    ...(room.header ? header(v) : []),
    ...inletLine(v, room.header),
    ...outletLine(v, room.drain),
    ...valve('inlet', v, valves.inlet),
    ...valve('outlet', v, valves.outlet),
    ...streams(view, v, room.drain),
    ...leak(v, view.state.leaking === true),
    ...gauge(view, v),
    ...(v.numeric ? [...transmitter(view, v), ...meter('inlet', view, v), ...meter('outlet', view, v)] : levelSwitches(view, context, v)),
    // ponytail: with no room for the header there is no post to take the upper cables to, and they are left out.
    ...(room.header ? upperLines(v, context) : []),
    ...lowerLines(v),
    ...namePlates(view, v),
    ...spill(v, view.state.spilling === true),
  ];
}

function tankModel(view: PartView, context: ModelContext): Piece[] {
  const v = vesselOf(view, context);
  return [
    ...vesselPieces(v, view.state.spilling === true),
    ...(context.parts ? plantFittings(view, context, v) : plainFittings(v, context)),
  ];
}

export const PROCESS: ModelFamily = { tank: tankModel };
