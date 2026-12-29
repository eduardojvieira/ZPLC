/**
 * The stop blade, the pusher and the diverter arm of a plant (PL-10): what moves each is a pneumatic cylinder with its air, held by a
 * frame, with its valve and its name. The core gives them a stroke and little room, so the first two have a cylinder of several stages,
 * each inside the one before it. Their pose moves with the state: what stands still in the world is drawn back by the travel. Every
 * piece keeps its shape, so no stroke makes new geometry.
 */
import type { PartView, Quat, Vec3 } from '../../contracts';
import { catalogue } from '../../core/catalogue';
import {
  AIM,
  airHose,
  box,
  conjugate,
  FACING,
  floorBox,
  levellingLeg,
  MIN_STAND,
  openPlate,
  piece,
  placed,
  pneumaticCylinder,
  rod,
  slotted,
  type Aim,
  type ModelContext,
  type Piece,
} from './shared';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const tidy = (v: number): number => Math.round(v * 1e5) / 1e5 + 0;
/** A piece with its measures free of noise: they are sums with the travel in them, and a shape that changes is made again. */
function steady(p: Piece): Piece {
  const s = p.shape;
  if (s.kind === 'box') return { ...p, shape: { ...s, size: s.size.map(tidy) as unknown as Vec3 } };
  if (s.kind === 'cylinder') return { ...p, shape: { ...s, radius: tidy(s.radius), length: tidy(s.length) } };
  if (s.kind === 'extrusion') return { ...p, shape: { ...s, length: tidy(s.length) } };
  if (s.kind === 'tube') return { ...p, shape: { ...s, points: s.points.map((v) => v.map(tidy) as unknown as Vec3) } };
  return p;
}
/** A setting of the part: its scene part's, else the default the catalogue declares. */
export function settingOf(view: PartView, context: ModelContext, key: string, fallback: number): number {
  const set = context.scenePart?.config[key];
  return num(set, num(catalogue.get(view.part)?.config[key]?.default, fallback));
}

/** The ways a stop can stand under its belt: the side of its cylinder the beam is on, how much farther from it, how much lower its name. */
const STOP_WAYS = [0, 0.15].flatMap((lower) =>
  [0, 0.03, 0.07, 0.1].flatMap((farther) => [1, -1].map((hand) => [hand, farther, lower] as const)),
);
/** The ways a pusher can stand: on which side of its rail the valve is, and how much farther behind the plate the cylinder. */
const PUSH_WAYS = [
  [1, 0],
  [-1, 0],
  [1, 0.05],
  [-1, 0.05],
  [1, 0.1],
  [-1, 0.1],
  [1, 0.15],
  [-1, 0.15],
] as const;
/** How many ways to stand each of them has; the plan of the scene picks one (`way` of ModelContext). */
export const WAYS: Readonly<Record<string, number>> = { 'stop-blade': STOP_WAYS.length, pusher: PUSH_WAYS.length };
/** What of a stop or a pusher goes with its stroke. */
export const TRAVELS = /^(blade|plate(-boss)?$|rod$|stage-)/;

/** The most stages a cylinder has, how far each stays inside the one before it, and how thin the last is beside the barrel. */
const STAGES = { most: 5, overlap: 0.005, thinnest: 0.26 } as const;

interface Staged {
  aim: Aim;
  radius: number;
  /** From the face of the front cap to the back of the rear one. */
  length: number;
  stroke: number;
  extended: number;
  /** How far the last stage is out when the cylinder is in. */
  gap: number;
  ports?: 'top' | 'left' | 'right';
  told: readonly [rear: unknown, front: unknown];
}

/**
 * A cylinder whose rod goes out farther than its barrel is long: stages that slide in one another, each its share of the way. The last
 * one is the slot `rod`, the others `stage-<k>`; the rest is a `pneumaticCylinder` with the slots `cylinder-*`.
 */
function stagedCylinder(at: Vec3, { aim, radius: r, length, stroke, extended, gap, ports, told }: Staged) {
  const f = clamp01(extended);
  const made = pneumaticCylinder('cylinder', at, {
    ...{ aim, radius: r, stroke: Math.max(0.01, length - 0.02 - 1.8 * r), extended: f, ports, told },
  });
  const count = Math.min(STAGES.most, Math.max(1, Math.ceil(stroke / Math.max(0.02, length - 1.8 * r - STAGES.overlap))));
  const share = stroke / count;
  // In, each shows a step of the one inside it; the last one reaches what it moves.
  const shown = (k: number) => (k === 0 ? 0 : gap * (0.4 + (0.6 * k) / count));
  const stages = Array.from({ length: count }, (_, i) => {
    const k = i + 1;
    // The first one also goes through the front cap. Out, each still has its end in the one before it.
    const long = share + shown(k) - shown(i) + STAGES.overlap + (i === 0 ? 0.9 * r : 0);
    const front = shown(k) + k * share * f;
    const radius = r * (0.62 - ((0.62 - STAGES.thinnest) * i) / Math.max(1, count - 1));
    return piece(k === count ? 'rod' : `stage-${k}`, rod(radius, long, 'z'), [0, 0, front - long / 2], 'chrome');
  });
  return { ...made, pieces: [...made.pieces.filter(({ slot }) => !/^cylinder-(rod|nut)$/.test(slot)), ...placed(stages, at, AIM[aim])] };
}

/** A valve block, `at` its middle, with its two coils; hoses go into its top. */
export const valveBlock = (at: Vec3): Piece[] => [
  piece('valve', box([0.036, 0.032, 0.07], 0.002), at, 'collar'),
  ...[-1, 1].map((k) =>
    piece(`valve-coil-${k > 0 ? 'b' : 'a'}`, box([0.022, 0.022, 0.022], 0.002), [at[0], at[1], at[2] + k * 0.046], 'motor'),
  ),
];

// ---------------------------------------------------------------------------------------------------------------------
// The stop blade: its cylinder is under the belt, on a beam between two posts beside the frame of the belt
// ---------------------------------------------------------------------------------------------------------------------

const STOP = { radius: 0.034, longest: 0.2, gap: 0.016, beam: 0.02, sink: 0.02, travelMs: 400 } as const;

export function stopWorks(view: PartView, way = 0): Piece[] {
  const { longest, gap, beam, sink, travelMs } = STOP;
  const [hand, farther, lower] = STOP_WAYS[way]!;
  const [thickness, height, width] = view.pose.size;
  const f = clamp01(num(view.state.travelMs, 0) / travelMs);
  const stroke = height + sink;
  const surface = (1 - f) * stroke - height / 2; // of the belt, in the frame of the blade
  const floor = -view.pose.p[1];
  const seat = surface - stroke - gap; // the face of the front cap: the blade is right over it when it is down
  const length = Math.min(longest, seat - floor - 0.012);
  const r = Math.min(STOP.radius, length * 0.22);
  const ports = hand > 0 ? 'left' : 'right';
  const told = [view.signals.retracted, view.signals.extended] as const;
  const cylinder = stagedCylinder([0, seat, 0], { aim: '+y', radius: r, length, stroke, extended: f, gap, ports, told });
  const x = hand * (r + beam / 2 + farther);
  const y = Math.max(floor + beam / 2, seat - 0.45 * r - beam / 2);
  const under = surface - 0.12; // the foot of a rail of the belt
  const pieces: Piece[] = [
    piece('blade', box([thickness, height, width], 0.004), [0, 0, 0], 'steel'),
    piece('blade-foot', box([Math.max(thickness, 0.05), 0.008, 0.09], 0.001), [0, -height / 2 - 0.004, 0], 'steel'),
    ...cylinder.pieces,
    piece('bracket', slotted(beam, beam, width, 'z'), [x, y, 0], 'frame'),
  ];
  // The posts stand on the floor and reach the rails of the belt, where there are any over them.
  const posts = under - y > MIN_STAND;
  const [low, high] = [y - beam / 2, posts ? under : y + beam / 2];
  const foot = 0.008;
  for (const [side, z] of [
    ['a', -(width / 2 + beam / 2)],
    ['b', width / 2 + beam / 2],
  ] as const)
    pieces.push(
      piece(`bracket-post-${side}`, slotted(beam, beam, high - floor - foot, 'y'), [x, (high + floor + foot) / 2, z], 'frame'),
      piece(`bracket-foot-${side}`, box([0.06, foot, 0.04], 0.001), [x, floor + foot / 2, z], 'steel'),
    );
  // The valve is on the beam, on the side a person looks from; its air comes out of the floor.
  const valve: Vec3 = [x - hand * (beam / 2 + 0.018), y, -0.17];
  const hose = (end: 'rear' | 'front', to: number): Piece => {
    const [hx, hy, hz] = cylinder.air[end];
    const over = valve[1] + 0.016;
    return airHose(`hose-${end}`, [
      [hx, hy, hz],
      [hx - hand * 0.018, hy, hz - 0.006],
      [hx - hand * 0.012, Math.max(over + 0.02, hy), -0.08],
      [valve[0], over + 0.028, valve[2] + to],
      [valve[0], over, valve[2] + to],
    ]);
  };
  pieces.push(...valveBlock(valve), hose('rear', 0.02), hose('front', -0.012));
  const room = valve[1] - 0.016 - floor > 0.05;
  const end: Vec3 = [valve[0] - hand * (room ? 0.05 : 0.09), floor + 0.013, valve[2]];
  const down: Vec3[] = room
    ? [
        [valve[0], valve[1] - 0.016, valve[2]],
        [valve[0], (valve[1] + floor) / 2, valve[2]],
        [valve[0] - hand * 0.01, floor + 0.035, valve[2]],
      ]
    : [
        [valve[0] - hand * 0.018, valve[1], valve[2]],
        [valve[0] - hand * 0.035, valve[1], valve[2]],
      ];
  pieces.push(airHose('supply', [...down, end]), ...floorBox('supply', end, floor));
  // Its name is on what holds it, on both sides: on the posts, or on the ends of the beam where the belt lies too low for them.
  const tagY = posts ? Math.max(low + 0.03, high - 0.05 - lower) : y;
  for (const [side, k] of [
    ['front', 1],
    ['back', -1],
  ] as const)
    // On a spacer, so that it is before the legs of the belt where one is near.
    pieces.push(
      piece(`tag-stay-${side}`, box([0.02, 0.02, 0.012], 0), [x, tagY, k * (width / 2 + beam + 0.006)], 'steel'),
      ...openPlate(side, view.name, [x, tagY, k * (width / 2 + beam + 0.012)], FACING[side], 0.13),
    );
  return pieces.map(steady);
}

// ---------------------------------------------------------------------------------------------------------------------
// The pusher: its cylinder lies on a rail on two legs beside the belt
// ---------------------------------------------------------------------------------------------------------------------

const PUSH = { radius: 0.04, length: 0.35, gap: 0.05, rail: 0.04 } as const;

export function pusherWorks(view: PartView, stroke: number, way = 0): Piece[] {
  const { radius: r, length, rail } = PUSH;
  const [hand, farther] = PUSH_WAYS[way]!;
  const gap = PUSH.gap + farther;
  const [width, height, thickness] = view.pose.size;
  const f = clamp01(num(view.state.fraction, 0));
  const floor = -view.pose.p[1];
  const front = -f * stroke - thickness / 2 - gap;
  const middle = front - length / 2;
  const told = [view.signals.retracted, view.signals.extended] as const;
  const cylinder = stagedCylinder([0, 0, front], { aim: '+z', radius: r, length, stroke, extended: f, gap, told });
  const seat = -r;
  const pieces: Piece[] = [
    piece('plate', box([width, height, thickness], 0.004), [0, 0, 0], 'painted'),
    piece('plate-boss', box([0.07, 0.07, 0.008], 0.001), [0, 0, -thickness / 2 - 0.004], 'steel'),
    ...cylinder.pieces,
  ];
  if (seat - floor <= MIN_STAND + rail) return pieces;
  const rear = middle - length * 0.3;
  pieces.push(
    piece('stand-rail', slotted(rail, rail, length * 0.94, 'z'), [0, seat - rail / 2, middle], 'frame'),
    ...levellingLeg('a', 0, rear, seat - rail, floor),
    ...levellingLeg('b', 0, middle + length * 0.3, seat - rail, floor),
  );
  const valve: Vec3 = [hand * (rail / 2 + 0.018), seat - rail / 2, middle];
  const hose = (end: 'rear' | 'front', to: number): Piece => {
    const [hx, hy, hz] = cylinder.air[end];
    return airHose(`hose-${end}`, [
      [hx, hy, hz],
      [hx, hy + 0.018, hz],
      [hx + hand * 0.02, hy + 0.028, hz + Math.sign(valve[2] - hz) * 0.02],
      [hand * (r + 0.015), hy, hz + Math.sign(valve[2] - hz) * 0.05],
      [hand * (r + 0.02), 0.02, (hz + valve[2] + to) / 2],
      [hand * (r + 0.012), -0.03, valve[2] + to],
      [valve[0], valve[1] + 0.016, valve[2] + to],
    ]);
  };
  pieces.push(...valveBlock(valve), hose('rear', -0.018), hose('front', 0.018));
  const x = hand * (rail / 2 + 0.006);
  const end: Vec3 = [x, floor + 0.013, rear - 0.1];
  pieces.push(
    airHose('supply', [
      [valve[0], valve[1] - 0.016, valve[2]],
      [valve[0], valve[1] - 0.05, valve[2] - 0.02],
      [x, valve[1] - 0.11, rear + 0.02],
      [x, valve[1] - 0.16, rear],
      [x, floor + 0.06, rear],
      [x, floor + 0.03, rear - 0.03],
      end,
    ]),
    ...floorBox('supply', end, floor),
    ...openPlate('back', view.name, [0, seat - rail - 0.045, rear - 0.02], FACING.back, 0.15),
    ...openPlate('front', view.name, [0, seat - rail - 0.045, middle + length * 0.3 + 0.02], FACING.front, 0.15),
  );
  return pieces.map(steady);
}

// ---------------------------------------------------------------------------------------------------------------------
// The diverter arm: a cylinder on a post turns its shaft by a lever
// ---------------------------------------------------------------------------------------------------------------------

/** The lever over the arm; how far behind the shaft the cylinder is pinned to its post; and the cylinder. */
const TURN = { lever: 0.1, over: 0.03, post: 0.36, radius: 0.02, edge: 0.012, hub: 0.04, shaft: 0.012, foot: 0.07, behind: 0.09 } as const;

const yawed = (angle: number): Quat => [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
const times = ([ax, ay, az, aw]: Quat, [bx, by, bz, bw]: Quat): Quat => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];

export function diverterWorks(view: PartView, context: ModelContext): Piece[] {
  const { lever, over, post, radius: r, edge, hub, shaft, foot, behind } = TURN;
  const [length, height, thickness] = view.pose.size;
  const whole = (settingOf(view, context, 'angleDeg', 45) * Math.PI) / 180;
  const angle = clamp01(num(view.state.fraction, 0)) * whole;
  const floor = -view.pose.p[1];
  const y = height / 2 + over;
  const pivot: Vec3 = [-length / 2, 0, 0];
  // What stands still is built with the arm at rest, and turned back by as much as the arm has turned.
  const rest = context.scenePart
    ? yawed((context.scenePart.rotationYDeg * Math.PI) / 180)
    : context.parts?.find(({ id }) => id === view.id)?.pose.q;
  const still = rest ? times(conjugate(view.pose.q), rest) : yawed(angle);
  // The end of the lever, from the pivot, as the arm turns towards +z.
  const tip = (a: number): readonly [number, number] => [lever * Math.sin(a), -lever * Math.cos(a)];
  const reach = (a: number) => Math.hypot(tip(a)[0] + post, tip(a)[1] + lever);
  const stroke = reach(whole) - reach(0);
  const barrel = stroke + 0.02 + 1.8 * r;
  const back = 0.024; // from the pin on the post to the rear cap
  const now = reach(angle);
  const [tx, tz] = tip(angle);
  const aim = yawed(Math.atan2(tx + post, tz + lever));
  const made = pneumaticCylinder('cylinder', [0, 0, back + barrel], {
    radius: r,
    stroke,
    extended: (now - reach(0)) / stroke,
    gap: reach(0) - back - barrel,
    told: [view.signals.home, view.signals.diverted],
  });
  const valve: Vec3 = [0, r + 0.03, back + 0.03];
  const hose = (end: 'rear' | 'front', to: number): Piece => {
    const [hx, hy, hz] = made.air[end];
    return airHose(`hose-${end}`, [
      [hx, hy, hz],
      [hx + 0.012, hy + 0.012, hz],
      [0.034, valve[1] + 0.004, (hz + valve[2]) / 2],
      [0.017, valve[1], valve[2] + to],
    ]);
  };
  const swinging = [
    ...made.pieces,
    piece('clevis', box([0.014, 0.022, back + 0.01], 0.001), [0, 0, back / 2], 'steel'),
    piece('valve', box([0.034, 0.026, 0.056], 0.002), valve, 'collar'),
    hose('rear', -0.01),
    hose('front', 0.012),
  ];
  const fixed: Piece[] = [
    ...levellingLeg('post', -post, -lever, y - 0.016, floor),
    piece('pin', rod(0.007, 0.034, 'y'), [-post, y, -lever], 'steel'),
  ];
  // The air comes up the post from the floor and into the valve, beside the pin that the cylinder turns on.
  const side = -lever - 0.026;
  const end: Vec3 = [-post, floor + 0.013, side - 0.09];
  fixed.push(
    airHose('supply', [
      [-post + 0.03, y + r + 0.03, -lever],
      [-post - 0.012, y + r + 0.03, -lever - 0.012],
      [-post, y - 0.03, side],
      [-post, (y + floor) / 2, side],
      [-post, floor + 0.06, side],
      [-post, floor + 0.03, side - 0.02],
      end,
    ]),
    ...floorBox('supply', end, floor),
    ...openPlate('back', view.name, [-post, y - 0.09, -lever - 0.032], FACING.back, 0.14),
    ...openPlate('front', view.name, [-post, y - 0.09, -lever + 0.02], FACING.front, 0.14),
    piece('tag-stay', box([0.02, 0.02, 0.014], 0), [-post + 0.012, y - 0.09, -lever - 0.026], 'steel'),
  );
  // The shaft turns in a bearing right beside the rail of the belt, held by a column that stands clear of it.
  const column = -height / 2 - 0.004 - floor;
  if (column > MIN_STAND)
    fixed.push(
      piece('column', rod(hub, column - 0.012, 'y'), [0, floor + 0.012 + (column - 0.012) / 2, -behind], 'housing'),
      piece('foot', rod(foot, 0.012, 'y'), [0, floor + 0.006, -behind], 'rubber'),
      piece('bearing', rod(shaft + 0.008, 0.05, 'y'), [0, floor + column - 0.025, 0], 'steel'),
      piece('bearing-arm', box([0.04, 0.04, behind], 0.002), [0, floor + column - 0.026, -behind / 2], 'steel'),
    );
  const pieces: Piece[] = [
    piece('arm', box([length, height, thickness - edge], 0.004), [0, 0, -edge / 2], 'painted'),
    piece('edge', box([length, height, edge], 0.002), [0, 0, (thickness - edge) / 2], 'rubber'),
    piece('shaft', rod(shaft, height + over + 0.03, 'y'), [pivot[0], (over + 0.03) / 2, 0], 'steel'),
    piece('lever-hub', rod(0.032, 0.022, 'y'), [pivot[0], y, 0], 'steel'),
    piece('lever', box([0.03, 0.01, lever], 0.002), [pivot[0], y - 0.016 + 0.005, -lever / 2], 'steel'),
    piece('lever-pin', rod(0.007, 0.034, 'y'), [pivot[0], y, -lever], 'steel'),
    ...placed(placed(swinging, [-post, y, -lever], aim), pivot, still),
    ...placed(fixed, pivot, still),
  ];
  return pieces.map(steady);
}
