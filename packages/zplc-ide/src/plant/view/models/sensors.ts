/**
 * Sensors (plan-vis C3): the diffuse photoelectric sensor, the light array, the scale, the vision sensor and the limit switch. Each
 * shows its state with a shape, not only a colour (VIS-003): a beam dashed or solid, digits on a readout, a lever that swings.
 *
 * The retro-reflective, inductive, capacitive and colour sensors publish the same view as the diffuse one (`sensor`); the kind their
 * catalogue entry declares rides in the view's state, and each kind is drawn its own way (owner decision 4).
 */
import type { BodyPose, PartView, Vec3 } from '../../contracts';
import { cuesFor } from '../cues';
import type { Role } from '../look';
import { BELT } from './conveyors';
import {
  box,
  cable,
  conjugate,
  extrusion,
  FACING,
  floorBox,
  MIN_STAND,
  openPlate,
  piece,
  pluggedCable,
  pointGap,
  rod,
  rotate,
  slotted,
  tagPlate,
  tagSize,
  type ModelContext,
  type ModelFamily,
  type Piece,
  type Section,
} from './shared';
import { scaleBase } from './stations';

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const lit = (on: boolean): Role => (on ? 'lamp' : 'lampOff');
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

// ---------------------------------------------------------------------------------------------------------------------
// Mounting: a bent plate to the frame of a belt in reach, a clamp on the back rail of the belt a part sits on, or a post
// ---------------------------------------------------------------------------------------------------------------------

/**
 * How far a belt frame may lie ahead of a sensor's lens, and below it, for the sensor's bracket to reach it. A sensor higher above the
 * rail stands on a post (the stacked sensors of a height check: two brackets on one spot of the rail would be drawn twice).
 */
const MOUNT_REACH = { ahead: 0.35, below: 0.15 } as const;

/**
 * Where a bracket from `from` (a point of the part's frame) along the part's +x meets the frame of a belt that +x crosses: the top of
 * the outer face of the near rail, in the part's frame. Null when no belt frame lies ahead of `from` and below it, within reach.
 */
function railAhead(view: PartView, parts: readonly PartView[], from: Vec3): Vec3 | null {
  const beam = rotate(view.pose.q, [1, 0, 0]);
  const origin = plus(view.pose.p, rotate(view.pose.q, from));
  let best: Vec3 | null = null;
  for (const belt of parts) {
    if (belt.part !== 'belt') continue;
    const [length, thickness, width] = belt.pose.size;
    const back = conjugate(belt.pose.q);
    const lens = rotate(back, minus(origin, belt.pose.p)); // the origin and the direction in the belt's frame
    const along = rotate(back, beam);
    const side = Math.sign(lens[2]);
    const face = width / 2 + BELT.rail.width;
    const railTop = thickness / 2 + BELT.rail.lip;
    const gap = Math.abs(lens[2]) - face;
    const drop = lens[1] - railTop;
    if (Math.abs(lens[0]) > length / 2 - BELT.drum || gap <= 0 || gap > MOUNT_REACH.ahead || drop < 0 || drop > MOUNT_REACH.below) continue;
    if (along[2] * side > -0.9) continue; // the direction must cross the belt
    const at = rotate(belt.pose.q, [lens[0], railTop, side * face]);
    const local = rotate(conjugate(view.pose.q), minus(plus(belt.pose.p, at), view.pose.p));
    if (!best || local[0] < best[0]) best = local;
  }
  return best;
}

/**
 * The top of the outer face of the back rail (on the part's -z side) of the belt a part sits on, under the part's origin, in the
 * part's frame: where a post for a part over the band is clamped. Null when the part is not on the top of a belt, or lies across it.
 */
function backRail(view: PartView, parts: readonly PartView[]): Vec3 | null {
  for (const belt of parts) {
    if (belt.part !== 'belt') continue;
    const [length, thickness, width] = belt.pose.size;
    const back = conjugate(belt.pose.q);
    const at = rotate(back, minus(view.pose.p, belt.pose.p));
    if (Math.abs(at[0]) > length / 2 || Math.abs(at[2]) > width / 2 || Math.abs(at[1] - thickness / 2) > 0.05) continue;
    const rear = rotate(back, rotate(view.pose.q, [0, 0, -1]));
    if (Math.abs(rear[2]) < 0.9) continue;
    const rail = rotate(belt.pose.q, [at[0], thickness / 2 + BELT.rail.lip, Math.sign(rear[2]) * (width / 2 + BELT.rail.width)]);
    return rotate(conjugate(view.pose.q), minus(plus(belt.pose.p, rail), view.pose.p));
  }
  return null;
}

/**
 * Where a sensor is mounted on a belt frame, in its own frame, or null for a post to the floor: the diffuse sensor and the limit switch
 * on the near rail their beam or lever crosses, the scale and the vision sensor on the back rail of the belt they sit on.
 */
export function sensorMount(view: PartView, parts: readonly PartView[]): Vec3 | null {
  switch (view.part) {
    case 'sensor':
      return railAhead(view, parts, [0, 0, 0]);
    case 'limit-switch':
      return railAhead(view, parts, [-view.pose.size[0] / 2, 0, 0]);
    case 'scale':
    case 'vision-sensor':
      return backRail(view, parts);
    default:
      return null;
  }
}

/**
 * What holds a housing whose centre is at x = `x`, its rear end at `rear` and its bottom at `under`: a bent plate under it out to the
 * rail at `mount`, then down the rail's outer face, bolted to it below its top edge; or, with no mount, a plate on a post to the floor.
 */
function stand(mount: Vec3 | null | undefined, x: number, rear: number, under: number, floor: number): Piece[] {
  if (mount) {
    const t = 0.004;
    const low = mount[1] - 0.06;
    const bolt = Math.min(mount[1] - 0.03, (under + low) / 2); // on the plate, however low the housing sits
    return [
      piece('bracket-arm', box([mount[0] - rear, t, 0.044], 0.001), [(rear + mount[0]) / 2, under - t / 2, 0], 'steel'),
      piece('bracket-plate', box([t, under - low, 0.044], 0.001), [mount[0] - t / 2, (under + low) / 2, 0], 'steel'),
      ...[-0.012, 0.012].map((z) => piece(`bolt-${z > 0 ? 'b' : 'a'}`, rod(0.006, 0.005, 'x'), [mount[0] - t - 0.0025, bolt, z], 'steel')),
    ];
  }
  const pieces = [piece('bracket', box([0.04, 0.005, 0.05], 0.0015), [x, under - 0.0025, 0], 'steel')];
  const post = under - 0.005 - floor;
  if (post > MIN_STAND) {
    pieces.push(piece('post', rod(0.008, post, 'y'), [x, floor + post / 2, 0], 'steel'));
    // A taller mast stands on a wider foot (two sensors stacked on one spot keep two distinct feet).
    const foot = 0.06 + 0.02 * Math.min(post, 2);
    pieces.push(piece('base', box([foot, 0.01, foot], 0.002), [x, floor + 0.005, 0], 'steel'));
  }
  return pieces;
}

/**
 * A square profile post for a part over a belt, at x = `x`, up to `top`: clamped by a plate bolted to the back rail's outer face at
 * `mount`, or standing on a base plate on the floor at z = `z`. Returns its pieces and the z of its axis.
 */
function mast(mount: Vec3 | null | undefined, x: number, z: number, top: number, floor: number): { pieces: Piece[]; z: number } {
  const size = 0.03;
  if (mount) {
    const t = 0.004;
    const at = mount[2] - t - size / 2; // outside the rail's outer face, behind the clamp plate
    const bottom = mount[1] - 0.08;
    return {
      z: at,
      pieces: [
        piece('clamp', box([0.07, 0.08, t], 0.001), [x, mount[1] - 0.04, mount[2] - t / 2], 'steel'),
        ...[-0.022, 0.022].map((dx) =>
          piece(`bolt-${dx > 0 ? 'b' : 'a'}`, rod(0.006, 0.005, 'z'), [x + dx, mount[1] - 0.04, mount[2] - t - 0.0025], 'steel'),
        ),
        piece('post', slotted(size, size, top - bottom, 'y'), [x, (top + bottom) / 2, at], 'frame'),
      ],
    };
  }
  const plate = 0.01;
  return {
    z,
    pieces: [
      piece('post', slotted(size, size, top - floor - plate, 'y'), [x, (top + floor + plate) / 2, z], 'frame'),
      piece('base', box([0.14, plate, 0.14], 0.002), [x, floor + plate / 2, z], 'steel'),
    ],
  };
}

/**
 * What a post over a belt has in a scene: the cable that comes from `from` to its side and down it, into the rail that carries it or to a
 * box on the floor, and the name of the part on both faces, its middle at `tagY`.
 */
function mastWiring(view: PartView, mount: Vec3 | null | undefined, x: number, z: number, from: readonly Vec3[], tagY: number): Piece[] {
  const floor = -view.pose.p[1];
  const beside = x + 0.0195; // the side of the post
  const low = Math.min(...from.map((p) => p[1])) - 0.03;
  const down: Vec3[] = mount
    ? [
        [beside, mount[1] - 0.02, z],
        [beside + 0.012, mount[1] - 0.042, z + 0.004],
        [beside + 0.04, mount[1] - 0.049, mount[2] - 0.003],
        [beside + 0.055, mount[1] - 0.049, mount[2] + 0.001],
      ]
    : [
        [beside, floor + 0.06, z],
        [beside, floor + 0.03, z - 0.04],
        [beside, floor + 0.013, z - 0.11],
      ];
  return [
    cable('cable', [...from, [beside, low, z], ...down], 0.0035),
    ...(mount ? [] : floorBox('cable', down.at(-1)!, floor)),
    ...openPlate('front', view.name, [x, tagY, z + 0.015], FACING.front, NAME_WIDEST),
    ...openPlate('back', view.name, [x, tagY, z - 0.015], FACING.back, NAME_WIDEST),
  ];
}

// ---------------------------------------------------------------------------------------------------------------------
// Seven-segment readout: lit segments are drawn and dark ones are not, so a reading is told by its shape
// ---------------------------------------------------------------------------------------------------------------------

const SEGMENTS: Readonly<Record<string, string>> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abdeg',
  '3': 'abcdg',
  '4': 'bcfg',
  '5': 'acdfg',
  '6': 'acdefg',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  '-': 'g',
};

/**
 * `text` (digits, '-' and '.') right-aligned in `cells` seven-segment cells `h` tall, on a face that looks along +z, the row centred
 * on `at`: slots `<prefix><cell>-<a..g>` and `point-<cell>`, each segment shown only while lit. The gap with the point is wider.
 */
function readout(prefix: string, text: string, cells: number, at: Vec3, h: number, role: Role): Piece[] {
  const [w, t, depth] = [0.55 * h, 0.14 * h, 0.002];
  const pitch = w + 0.35 * h;
  const gap = pointGap(t, t);
  const chars = text.replace('.', '');
  const shift = cells - chars.length;
  const point = text.includes('.') ? shift + text.indexOf('.') - 1 : -1; // the cell the point follows
  const spread = point < 0 ? 0 : gap - (pitch - w);
  const across = box([w - 2 * t, t, depth], 0);
  const upright = box([t, h / 2 - t, depth], 0);
  const pieces: Piece[] = [];
  for (let k = 0; k < cells; k++) {
    const on = SEGMENTS[chars[k - shift] ?? ''] ?? '';
    const x = at[0] + (k - (cells - 1) / 2) * pitch + (k <= point ? -spread : spread) / 2;
    const [y, z] = [at[1], at[2]];
    const [left, right] = [x - w / 2 + t / 2, x + w / 2 - t / 2];
    const segments: Array<[string, Piece['shape'], number, number]> = [
      ['a', across, x, y + h / 2 - t / 2],
      ['b', upright, right, y + h / 4],
      ['c', upright, right, y - h / 4],
      ['d', across, x, y - h / 2 + t / 2],
      ['e', upright, left, y - h / 4],
      ['f', upright, left, y + h / 4],
      ['g', across, x, y],
    ];
    for (const [s, shape, sx, sy] of segments) pieces.push(piece(`${prefix}${k}-${s}`, shape, [sx, sy, z], role, on.includes(s)));
    pieces.push(piece(`point-${k}`, box([t, t, depth], 0), [x + (w + gap) / 2, y - h / 2 + t / 2, z], role, k === point));
  }
  return pieces;
}

// ---------------------------------------------------------------------------------------------------------------------
// Photoelectric sensor: a neutral housing with its lens and an output lamp, on a bent bracket bolted to the frame of the belt its
// beam crosses (or on a post to the floor when no belt frame is in reach), and its fine beam
// ---------------------------------------------------------------------------------------------------------------------

/** The beam: a 6 mm line, solid while the sensor detects; while it is clear, a dash every `dash` metres, a sixth of it long. */
export const SENSOR = { dash: 0.06, beamRadius: 0.003, dashRadius: 0.0018, spot: 0.028 } as const;

/**
 * How far from its lens the light of a sensor meets the nearest item, or null when it meets none within its range (PL-22): that is where
 * its spot is seen. The beam runs along the sensor's +x; an item is its box, turned as it lies.
 */
export const beamSpot = (view: PartView, items: readonly Box[]): number | null => beamHit(view, items)?.at ?? null;
type Box = Pick<BodyPose, 'p' | 'q' | 'size'>;

/** That place, and the item that is there. */
export function beamHit<T extends Box>(view: PartView, items: readonly T[]): { at: number; item: T } | null {
  const range = num(view.state.beamLength, 0);
  const along = rotate(view.pose.q, [1, 0, 0]);
  let nearest: { at: number; item: T } | null = null;
  for (const item of items) {
    const back = conjugate(item.q);
    const from = rotate(back, minus(view.pose.p, item.p));
    const way = rotate(back, along);
    let [near, far] = [0, range];
    for (const i of [0, 1, 2] as const) {
      const half = item.size[i] / 2;
      if (Math.abs(way[i]) < 1e-9) {
        if (Math.abs(from[i]) > half) far = -1;
        continue;
      }
      const [a, b] = [(-half - from[i]) / way[i], (half - from[i]) / way[i]];
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    if (near <= far && (nearest === null || near < nearest.at)) nearest = { at: near, item };
  }
  return nearest;
}

/**
 * What an inductive or a capacitive sensor reaches (PL-22): a short field before its face that narrows to its end, never a beam. While it
 * is clear only the edge of its end is marked; while it detects the field is full.
 */
function nearField(on: boolean, range: number, r: number): Piece[] {
  const thin = 0.003;
  const end = range - thin / 2;
  const [edge, tick] = [r * 0.55, r * 0.5];
  return [
    piece('field', rod(r, thin, 'x'), [0.004, 0, 0], 'lamp', on),
    piece('field-middle', rod(r * 0.8, thin, 'x'), [(0.004 + end) / 2, 0, 0], 'lamp', on),
    piece('field-end', rod(edge, thin, 'x'), [end, 0, 0], 'lamp', on),
    ...[-1, 1].flatMap((k) => [
      piece(`field-edge-y${k > 0 ? 'b' : 'a'}`, box([thin, thin, tick], 0), [end, k * edge, 0], 'zone', !on),
      piece(`field-edge-z${k > 0 ? 'b' : 'a'}`, box([thin, tick, thin], 0), [end, 0, k * edge], 'zone', !on),
    ]),
  ];
}

/**
 * The body of each beam sensor kind, behind the beam's origin (the face of its lens), with its output lamp and the bezel that glows
 * while it detects; `under` is the bottom of the body and `x` the middle the bracket holds. Its cable goes in at `rear`, and its name plate
 * stands on `seat` when it is on a post. A reflector `shines` by the light that reaches it, whatever the output says.
 */
interface Body {
  pieces: Piece[];
  x: number;
  under: number;
  rear: readonly [x: number, y: number];
  seat: readonly [x: number, y: number];
}
function sensorBody(kind: unknown, on: boolean, length: number, floor: number, shines: boolean): Body {
  switch (kind) {
    case 'inductive': {
      // A threaded steel barrel with two lock nuts and a green sensing face; the lamp is a ring at its rear end.
      const x = -0.03;
      return {
        x,
        under: -0.012,
        rear: [-0.068, 0],
        seat: [-0.03, 0.008],
        pieces: [
          ...nearField(on, length, 0.045),
          piece('barrel', rod(0.009, 0.06, 'x'), [x, 0, 0], 'steel'),
          piece('face', rod(0.0085, 0.003, 'x'), [-0.0015, 0, 0], 'head'),
          piece('nut-a', box([0.006, 0.024, 0.024], 0.001), [-0.048, 0, 0], 'collar'),
          piece('nut-b', box([0.006, 0.024, 0.024], 0.001), [-0.012, 0, 0], 'collar'),
          piece('bezel', rod(0.0095, 0.002, 'x'), [-0.004, 0, 0], lit(on)),
          piece('lamp', rod(0.0095, 0.008, 'x'), [-0.064, 0, 0], lit(on)),
        ],
      };
    }
    case 'capacitive': {
      // A thick plastic barrel closed by a wider flat face cap, with a tall sensitivity knob on top; the lamp is a ring at its rear.
      const x = -0.04;
      return {
        x,
        under: -0.024,
        rear: [-0.085, 0],
        seat: [-0.034, 0.019],
        pieces: [
          ...nearField(on, length, 0.055),
          piece('barrel', rod(0.02, 0.07, 'x'), [x, 0, 0], 'housing'),
          piece('face', rod(0.024, 0.006, 'x'), [-0.004, 0, 0], 'collar'),
          piece('knob', rod(0.007, 0.024, 'y'), [-0.055, 0.032, 0], 'steel'),
          piece('bezel', rod(0.021, 0.002, 'x'), [-0.008, 0, 0], lit(on)),
          piece('lamp', rod(0.0205, 0.01, 'x'), [-0.08, 0, 0], lit(on)),
        ],
      };
    }
    case 'colour': {
      // A wide head with a sloped top and two lenses, one over the other (the light it sends and the eye that reads the colour), on a
      // slimmer housing behind it. It looks at the belt from beside it, so a person may have its back before them: what glows of it is
      // a rim behind the head, wider than it, and the housing under its lid.
      const back = -0.06;
      const head: Section = [
        [-0.015, -0.036],
        [0.015, -0.036],
        [0.015, 0.036],
        [-0.015, 0.012],
      ];
      return {
        x: back,
        under: -0.036,
        rear: [-0.085, -0.014],
        seat: [-0.07, 0.011],
        pieces: [
          piece('head', extrusion(head, 0.07, 'z'), [-0.0165, 0, 0], 'housing'),
          piece('housing', box([0.05, 0.04, 0.036], 0.004), [back, -0.012, 0], 'housing'),
          piece('bezel', box([0.003, 0.068, 0.064], 0.0005), [-0.0015, 0, 0], lit(on)),
          piece('lens-a', rod(0.011, 0.004, 'x'), [-0.0005, 0.017, 0], 'lens'),
          piece('lens-b', rod(0.011, 0.004, 'x'), [-0.0005, -0.017, 0], 'lens'),
          piece('rim', box([0.008, 0.094, 0.092], 0.0015), [-0.0355, 0, 0], lit(on)),
          piece('lamp', box([0.052, 0.034, 0.0385], 0.001), [back, -0.007, 0], lit(on)),
        ],
      };
    }
    default: {
      // The diffuse housing; the retro-reflective one adds the reflector its beam is aimed at, on its own post.
      const back = -0.036;
      // The one with a reflector stands on a post, far from the eye: what glows of it is larger.
      const far = kind === 'retro-reflective';
      const [rim, cap]: [Vec3, number] = far ? [[0.008, 0.08, 0.072], 0.034] : [[0.008, 0.06, 0.052], 0.022];
      const pieces: Piece[] = [
        piece('housing', box([0.07, 0.048, 0.04], 0.005), [back, 0, 0], 'housing'),
        piece('lens', box([0.002, 0.036, 0.026], 0.0006), [0.0006, 0, 0], 'lens'), // the dark window the light goes out and comes back by
        piece('emitter', rod(0.0042, 0.001, 'x'), [0.0018, 0, 0], 'emit'), // its light source, which never goes out
        piece('receiver', rod(0.0065, 0.001, 'x'), [0.0017, -0.0115, 0], 'glass'),
        piece('bezel', box(rim, 0.0015), [-0.004, 0, 0], lit(on)), // a rim round its face that glows while it detects
        piece('lamp', box([0.062, cap, 0.043], 0.002), [back, 0.029 - cap / 2, 0], lit(on)), // the top of the housing, seen from every side
        ...[-1, 1].flatMap((side) =>
          [
            [back + 0.024, 0.015],
            [back - 0.024, -0.015],
          ].map(([sx, sy], k) => piece(`screw-${k}${side}`, rod(0.0038, 0.002, 'z'), [sx!, sy!, side * 0.0205], 'steel')),
        ),
      ];
      if (far) {
        pieces.push(
          piece('reflector', box([0.006, 0.08, 0.08], 0.001), [length + 0.003, 0, 0], 'collar'),
          piece('reflector-face', box([0.001, 0.07, 0.07], 0), [length - 0.0005, 0, 0], shines ? 'emit' : 'mark'),
        );
        const post = -0.03 - floor;
        if (post > MIN_STAND)
          pieces.push(
            piece('reflector-post', rod(0.006, post, 'y'), [length + 0.003, floor + post / 2, 0], 'steel'),
            piece('reflector-base', box([0.07, 0.01, 0.07], 0.002), [length + 0.003, floor + 0.005, 0], 'steel'),
          );
      }
      return { x: back, under: -0.024, rear: [-0.071, -0.008], seat: [-0.044, 0.028], pieces };
    }
  }
}

/**
 * Who opens the scene looks along the belt from one end or the other: the plate of a sensor goes on that side of its housing, and the cable
 * on the other.
 */
const sideOf = (view: PartView, { eye }: ModelContext): 1 | -1 => (eye && rotate(conjugate(view.pose.q), eye)[2] < 0 ? -1 : 1);

function sensorModel(view: PartView, context: ModelContext): Piece[] {
  const cues = cuesFor(view);
  const detecting = cues.beam?.detecting === true;
  const length = typeof view.state.beamLength === 'number' && view.state.beamLength > 0 ? view.state.beamLength : 1;
  const floor = -view.pose.p[1];
  const body = sensorBody(view.state.kind, detecting, length, floor, context.spot === undefined ? !detecting : context.spot === null);
  const pieces: Piece[] = [...body.pieces, ...stand(context.mount, body.x, body.x - 0.035, body.under, floor)];
  const { kind } = view.state;
  const side = sideOf(view, context);
  if (context.parts)
    pieces.push(
      ...sensorCable(context.mount, body, floor, side, stacked(view, context, -1) ? CABLE_RUNS[1] : CABLE_RUNS[context.way ?? 0]!),
      ...sensorTag(view, context, body, floor, side),
    );
  if (kind === 'inductive' || kind === 'capacitive') return pieces; // no beam: its body has its field
  // The beam: a solid line while the sensor detects, a dashed one while it is clear (VIS-003, VIS-016); fine, like light. It ends on the
  // item it meets, in a spot: that light, thrown back, is what the sensor sees (PL-22).
  const spot = context.spot ?? null;
  const reach = Math.max(0.002, spot ?? length);
  // A colour sensor sends white light, and what comes back has the colour of the item.
  const [sent, seen] = kind === 'colour' ? (['spotWhite', SPOT_OF[context.spotColour ?? 'none']] as const) : (['beam', 'spot'] as const);
  pieces.push(piece('beam', rod(SENSOR.beamRadius, reach, 'x'), [reach / 2, 0, 0], sent, detecting));
  const dashes = Math.max(1, Math.floor(length / SENSOR.dash));
  const dash = rod(SENSOR.dashRadius, SENSOR.dash / 6, 'x');
  for (let k = 0; k < dashes; k++) {
    const x = (k + 0.5) * SENSOR.dash;
    pieces.push(piece(`dash-${k}`, dash, [x, 0, 0], sent, !detecting && x < reach));
    // The way back from the reflector, into the eye under the light.
    if (kind === 'retro-reflective')
      pieces.push(piece(`dash-back-${k}`, dash, [x + SENSOR.dash / 3, -0.0115, 0], 'beam', !detecting && x < reach));
  }
  pieces.push(piece('spot', rod(SENSOR.spot, 0.0012, 'x'), [reach - 0.0008, 0, 0], seen, spot !== null));
  return pieces;
}
const SPOT_OF = { red: 'spotRed', blue: 'spotBlue', none: 'spotWhite' } as const;

/** How far from the post of a sensor the box of its cable may be on the floor: near, and if something stands there farther. */
const CABLE_RUNS = [0.12, 0.22] as const;
/** How many they are; the plan of the scene picks one (`way` of ModelContext). */
export const CABLE_WAYS: Readonly<Record<string, number>> = { sensor: CABLE_RUNS.length };

/**
 * The connector at the back of a sensor and its cable: into the slot of the rail that carries it, or round its post and down behind it
 * to the floor. It goes on the side away from the plate with the name (F10).
 */
function sensorCable(
  mount: Vec3 | null | undefined,
  { x, under, rear }: Pick<Body, 'x' | 'under' | 'rear'>,
  floor: number,
  side: 1 | -1,
  away: number,
): Piece[] {
  const [back, plugY] = rear;
  const path: Vec3[] = mount
    ? [
        [back - 0.05, plugY - 0.012, 0.008],
        [back - 0.022, under - 0.014, 0.027],
        [(back + mount[0]) / 2, under - 0.02, 0.028],
        [mount[0] - 0.016, (under + mount[1]) / 2 - 0.01, 0.03],
        [mount[0] - 0.007, mount[1] - 0.034, 0.042],
        [mount[0] + 0.004, mount[1] - 0.049, 0.06],
      ]
    : [
        [back - 0.045, plugY - 0.016, 0.002],
        [back - 0.012, under - 0.024, 0.01],
        [x, under - 0.045, 0.013],
        [x + 0.0115, under - 0.075, 0.002],
        [x + 0.0115, floor + 0.06, 0],
        [x + 0.016, floor + 0.007, 0.05],
        [x + 0.016, floor + 0.007, away],
      ];
  const turnedTo = path.map(([px, py, pz]): Vec3 => [px, py, -side * pz]);
  return [...pluggedCable('cable', [back, plugY, 0], '-x', turnedTo), ...(mount ? [] : floorBox('cable', turnedTo.at(-1)!, floor))];
}

/** Whether another sensor stands right over this one (`way` 1) or right under it (-1): the two of a height check. */
const stacked = ({ pose: { p } }: PartView, { parts = [] }: ModelContext, way: 1 | -1): boolean =>
  parts.some(({ part, pose: { p: o } }) => {
    const up = (o[1] - p[1]) * way;
    return part === 'sensor' && up > 0 && up < 0.3 && Math.hypot(o[0] - p[0], o[2] - p[2]) < 0.1;
  });

/** Whether another sensor stands so near this one, at its height, that their names would lie on each other, and comes before it. */
const isSecond = ({ id, pose: { p } }: PartView, { parts = [] }: ModelContext): boolean =>
  parts.some(
    ({ id: other, part, pose: { p: o } }) =>
      part === 'sensor' && other > id && Math.abs(o[1] - p[1]) < 0.1 && Math.hypot(o[0] - p[0], o[2] - p[2]) < 0.2,
  );

/** The widest a name may be beside a sensor: another one may stand 0.3 m from it. */
const NAME_WIDEST = 0.23;
/** How far over its housing the name of a sensor on a post stands. */
const TAG_STEM = 0.05;
/**
 * A sensor on the rail of a belt with the room it takes there for what stands beside it: from its housing to the rail, and as far as its
 * name plate reaches, to both sides, since which one it is on is known only from the first view. Any other part is as it is.
 */
export function withPlateRoom(view: PartView, parts: readonly PartView[]): PartView {
  const mount = view.part === 'sensor' ? sensorMount(view, parts) : null;
  if (!mount) return view;
  const [x, y, z] = view.pose.size;
  const reach = 0.034 + tagSize(view.name, NAME_WIDEST).width + 0.008;
  return { ...view, pose: { ...view.pose, size: [Math.max(x, 2 * Math.abs(mount[0]) + 0.05), y, Math.max(z, 2 * reach)] } };
}

/**
 * The name plate of a sensor (F10): beside its bracket, clear of the housing and its cable for who looks from higher up, on an arm that
 * holds it over what the rail carries; or, on a post, on top of the housing, and on the post under one that has another over it.
 */
function sensorTag(view: PartView, context: ModelContext, body: Pick<Body, 'under' | 'seat'>, floor: number, side: 1 | -1): Piece[] {
  const { under, seat } = body;
  const { mount } = context;
  const { width, height } = tagSize(view.name, NAME_WIDEST);
  if (mount) {
    // Two sensors side by side on a rail: the names one under the other.
    const drop = isSecond(view, context) ? 0.066 : 0;
    const y = mount[1] - 0.042 - drop;
    const face = mount[0] - 0.022; // clear of the bearing and the tensioner of an end
    const z = 0.034 + width / 2;
    return [
      ...(drop ? [piece('tag-drop', box([0.004, drop, 0.014], 0), [face + 0.002, y + drop / 2, side * 0.014], 'steel')] : []),
      piece('tag-stay', box([0.018, 0.016, 0.012], 0.001), [mount[0] - 0.013, y - 0.008, side * 0.014], 'steel'),
      piece('tag-arm', box([0.004, 0.016, z], 0.001), [face + 0.002, y - 0.008, side * (0.008 + z / 2)], 'steel'),
      // The arm between two plates: who looks along the belt from the other end reads the name too.
      ...tagPlate('side', view.name, [face, y, side * z], FACING.left, NAME_WIDEST),
      ...tagPlate('behind', view.name, [face + 0.004, y, side * z], FACING.right, NAME_WIDEST),
    ];
  }
  const covered = stacked(view, context, 1);
  if (covered && under - floor < 0.27) return [];
  /** Its name on both faces, with what holds it `between` them. */
  const both = (x: number, y: number, between: number) => [
    ...tagPlate('side', view.name, [x, y, 0], FACING.left, NAME_WIDEST),
    ...tagPlate('behind', view.name, [x + between, y, 0], FACING.right, NAME_WIDEST),
  ];
  if (covered) return both(seat[0], under - 0.145, 0.016);
  // On a stem over the housing, so that who looks down from behind the plate sees the lamp and the light before it.
  return [
    piece('tag-stem', box([0.004, TAG_STEM, 0.014], 0), [seat[0] + 0.002, seat[1] + TAG_STEM / 2, 0], 'steel'),
    ...both(seat[0], seat[1] + TAG_STEM + height / 2, 0),
  ];
}

// ---------------------------------------------------------------------------------------------------------------------
// Light array: an emitter and a receiver column of anodised profile with end caps and a dark window, each on a stand, and a fine
// beam between them at each height the core casts one; the beams a box breaks are solid, the clear ones dashed
// ---------------------------------------------------------------------------------------------------------------------

/** A column's width (x) and depth (z), how far it runs past the end beams, its caps; a clear beam has a dash every `dash` metres. */
export const LIGHT_ARRAY = { width: 0.045, depth: 0.035, margin: 0.04, cap: 0.03, dash: 0.2 } as const;

function lightArrayModel(view: PartView, context: ModelContext): Piece[] {
  const beams = Math.max(1, Math.round(num(view.state.beams, 12)));
  const pitch = num(view.state.pitchM, 0.05);
  const span = view.pose.size[2]; // the beams run along +z from the part's origin
  const floor = -view.pose.p[1];
  const reading = num(view.signals[`${view.name}.height`], 0);
  const broken = Math.min(beams, Math.max(0, Math.round(reading / pitch))); // the core reads the top of the highest broken beam
  const { width, depth, margin, cap } = LIGHT_ARRAY;
  const [low, high] = [-margin, beams * pitch + margin];
  const pieces: Piece[] = [];
  for (const [end, face, out] of [
    ['a', 0, -1],
    ['b', span, 1],
  ] as const) {
    const z = face + (out * depth) / 2;
    pieces.push(
      piece(`column-${end}`, box([width, high - low, depth], 0.003), [0, (low + high) / 2, z], 'frame'),
      piece(`window-${end}`, box([0.02, beams * pitch, 0.002], 0), [0, (beams * pitch) / 2, face - out * 0.001], 'lens'),
      piece(`cap-${end}-top`, box([width + 0.006, cap, depth + 0.006], 0.004), [0, high + cap / 2, z], 'housing'),
      piece(`cap-${end}-bottom`, box([width + 0.006, cap, depth + 0.006], 0.004), [0, low - cap / 2, z], 'housing'),
    );
    const plate = 0.01;
    const post = low - cap - floor - plate;
    if (post > MIN_STAND)
      pieces.push(
        piece(`stand-${end}`, slotted(0.03, 0.03, post, 'y'), [0, floor + plate + post / 2, z], 'frame'),
        piece(`base-${end}`, box([0.12, plate, 0.12], 0.002), [0, floor + plate / 2, z], 'steel'),
      );
    // Each column has its own cable, down the side of its stand.
    if (context.parts && post > 0.1) {
      const id = end === 'b' ? 'cable' : 'cable-a';
      const x = 0.0185;
      const foot: Vec3 = [x + 0.09, floor + 0.013, z];
      pieces.push(
        cable(
          id,
          [[x, low - cap + 0.002, z], [x, floor + 0.07, z], [x + 0.012, floor + 0.035, z], [x + 0.04, floor + 0.016, z], foot],
          0.0035,
        ),
        ...floorBox(id, foot, floor),
      );
    }
  }
  // The name stands on the column that sends the light, for who looks along the belt from either end.
  if (context.parts) {
    const y = high + cap + tagSize(view.name, NAME_WIDEST).height / 2 - 0.001;
    pieces.push(
      ...tagPlate('front', view.name, [0, y, -depth / 2], FACING.right, NAME_WIDEST),
      ...tagPlate('back', view.name, [0, y, -depth / 2], FACING.left, NAME_WIDEST),
    );
  }
  // The receiver's output lamp, on its top cap.
  pieces.push(piece('lamp', rod(0.012, 0.006, 'y'), [0, high + cap + 0.003, span + depth / 2], lit(view.state.detect === true)));
  const dashes = Math.max(1, Math.floor(span / LIGHT_ARRAY.dash));
  const dash = span / dashes;
  for (let i = 0; i < beams; i++) {
    const y = (i + 0.5) * pitch;
    pieces.push(piece(`beam-${i}`, rod(SENSOR.beamRadius, span, 'z'), [0, y, span / 2], 'beam', i < broken));
    for (let k = 0; k < dashes; k++)
      pieces.push(piece(`dash-${i}-${k}`, rod(SENSOR.dashRadius, dash / 4, 'z'), [0, y, (k + 0.5) * dash], 'beam', i >= broken));
  }
  return pieces;
}

// ---------------------------------------------------------------------------------------------------------------------
// Scale: a stainless weighing frame on the band over its footprint (on a platform where no belt runs through it), and a weighing
// indicator on a post whose digits show the weight the program reads and whose lamp says the reading is stable
// ---------------------------------------------------------------------------------------------------------------------

/** The weighing frame's bars, the indicator (width, height, depth) and the height of its middle above the band, and its digits. */
export const SCALE = { bar: 0.02, barHeight: 0.004, inset: 0.04, indicator: [0.22, 0.12, 0.05], above: 0.4, digit: 0.036 } as const;

function scaleModel(view: PartView, context: ModelContext): Piece[] {
  const [length, , width] = view.pose.size;
  const floor = -view.pose.p[1];
  const { bar, barHeight: t, inset, indicator, above, digit } = SCALE;
  const weight = view.signals[`${view.name}.weight`];
  const stable = view.signals[`${view.name}.stable`] === true;
  const pieces: Piece[] = [
    piece('weigh-a', box([length - 2 * inset, t, bar], 0.001), [0, t / 2, -(width / 2 - bar / 2)], 'steel'),
    piece('weigh-b', box([length - 2 * inset, t, bar], 0.001), [0, t / 2, width / 2 - bar / 2], 'steel'),
    piece('weigh-c', box([bar, t, width - 2 * bar], 0.001), [-(length / 2 - inset - bar / 2), t / 2, 0], 'steel'),
    piece('weigh-d', box([bar, t, width - 2 * bar], 0.001), [length / 2 - inset - bar / 2, t / 2, 0], 'steel'),
  ];
  if (!context.mount)
    pieces.push(piece('platform', box([length, 0.02, width], 0.003), [0, -0.01, 0], 'steel'), ...(context.parts ? scaleBase(view) : []));
  // The indicator stands at the upstream end, behind the belt, above the items on it.
  const [iw, ih, id] = indicator;
  const x = -length / 2 + 0.04;
  const post = mast(context.mount, x, -width / 2 - 0.08, above - ih / 2, floor);
  const face = post.z + id / 2;
  const text = typeof weight === 'number' && Number.isFinite(weight) ? weight.toFixed(2) : '-';
  pieces.push(
    ...post.pieces,
    piece('indicator', box([iw, ih, id], 0.006), [x, above, post.z], 'housing'),
    piece('display', box([iw - 0.03, 0.06, 0.002], 0), [x, above + 0.018, face + 0.001], 'lens'),
    ...readout('digit-', text, 5, [x - 0.005, above + 0.018, face + 0.003], digit, 'lamp'),
    // Prominent front status band + top beacon so stable vs unsettled weight reads unmistakably at scene and sheet scale.
    piece('stable', box([iw - 0.03, 0.026, 0.006], 0.001), [x, above - 0.035, face + 0.003], lit(stable)),
    piece('stable-collar', box([0.132, 0.006, id - 0.004], 0.002), [x, above + ih / 2 + 0.003, post.z], 'collar'),
    piece('stable-beacon', box([0.12, 0.028, id - 0.01], 0.004), [x, above + ih / 2 + 0.02, post.z], lit(stable)),
  );
  if (context.parts) {
    const under = above - ih / 2;
    const from: Vec3[] = [
      [x + 0.05, under + 0.002, post.z],
      [x + 0.045, under - 0.02, post.z],
    ];
    const wiring = mastWiring(view, context.mount, x, post.z, from, under - 0.075);
    // On its own base the name is on the base.
    pieces.push(...wiring.filter((p) => context.mount || !p.slot.startsWith('tag')));
  }
  return pieces;
}

// ---------------------------------------------------------------------------------------------------------------------
// Vision sensor: a smart camera looking down at the middle of its field, with a ring light round its lens and the code it read on
// a display, on an arm from a post; its field marked on the band, dashed while empty and solid while an item is in it
// ---------------------------------------------------------------------------------------------------------------------

/** The camera body (width, height, depth), the width of the field's marks and the spacing of their dashes. */
export const VISION = { body: [0.07, 0.06, 0.09], line: 0.01, dash: 0.1 } as const;

function visionModel(view: PartView, context: ModelContext): Piece[] {
  const field = view.pose.size[0];
  const floor = -view.pose.p[1];
  const seen = view.state.detect === true;
  const code = view.signals[`${view.name}.code`];
  const [bw, bh, bd] = VISION.body;
  const height = field; // a lens of about 53 degrees sees a field as wide as it is high above it
  const centre = height + 0.03 + bh / 2; // the body, above the ring light
  const pieces: Piece[] = [
    piece('lens', rod(0.016, 0.03, 'y'), [0, height + 0.015, 0], 'lens'),
    piece('ring', rod(0.034, 0.015, 'y'), [0, height + 0.0225, 0], lit(seen)),
    piece('camera', box([bw, bh, bd], 0.006), [0, centre, 0], 'housing'),
    piece('lamp', rod(0.007, 0.004, 'y'), [bw / 2 - 0.015, centre + bh / 2 + 0.002, -bd / 2 + 0.015], lit(seen)),
    piece('display', box([0.036, 0.046, 0.002], 0), [0, centre, bd / 2 + 0.001], 'lens'),
    ...readout('code-', typeof code === 'number' ? String(Math.round(code)) : '-', 1, [0, centre, bd / 2 + 0.003], 0.032, 'lamp'),
  ];
  const post = mast(context.mount, 0, -field / 2 - 0.08, centre + 0.015, floor);
  const arm = -bd / 2 - post.z;
  pieces.push(...post.pieces, piece('arm', slotted(0.03, 0.03, arm, 'z'), [0, centre, (post.z - bd / 2) / 2], 'frame'));
  if (context.parts) {
    const from: Vec3[] = [
      [0.012, centre + bh / 2 - 0.002, -bd / 2 + 0.03],
      [0.012, centre + bh / 2 + 0.018, -bd / 2 + 0.01],
      [0.016, centre + 0.022, -bd / 2 - 0.03],
      [0.0195, centre + 0.006, post.z + 0.03],
    ];
    pieces.push(...mastWiring(view, context.mount, 0, post.z, from, centre - 0.08));
  }
  // The field on the band: four solid sides while an item is in it, dashed sides while it is empty.
  const { line, dash } = VISION;
  const h = 0.003;
  const n = Math.max(2, Math.round(field / dash));
  const step = field / n;
  for (const [side, along, a, b] of [
    ['n', 'x', 0, -field / 2],
    ['s', 'x', 0, field / 2],
    ['e', 'z', field / 2, 0],
    ['w', 'z', -field / 2, 0],
  ] as const) {
    const size = (l: number): Vec3 => (along === 'x' ? [l, h, line] : [line, h, l]);
    pieces.push(piece(`field-${side}`, box(size(along === 'x' ? field + line : field - line), 0), [a, h / 2, b], 'beam', seen));
    for (let k = 0; k < n; k++) {
      const u = -field / 2 + (k + 0.5) * step;
      pieces.push(piece(`edge-${side}-${k}`, box(size(step * 0.4), 0), along === 'x' ? [u, h / 2, b] : [a, h / 2, u], 'beam', !seen));
    }
  }
  return pieces;
}

// ---------------------------------------------------------------------------------------------------------------------
// Limit switch: a switch body with a rotary head and a roller lever that reaches to the far end of its contact zone, on a bracket
// bolted to the belt frame (or on a post); the lever swings while the switch makes contact
// ---------------------------------------------------------------------------------------------------------------------

/** The lever's swing while the switch makes contact, in radians, and the radius of its roller. */
export const LIMIT_SWITCH = { swing: (50 * Math.PI) / 180, roller: 0.015 } as const;

function limitSwitchModel(view: PartView, context: ModelContext): Piece[] {
  const reach = view.pose.size[0]; // the contact zone runs reach metres along +x from the switch's face; the origin is its middle
  const contact = view.state.contact === true;
  const floor = -view.pose.p[1];
  const side = sideOf(view, context);
  const { swing, roller } = LIMIT_SWITCH;
  const x = -reach / 2 - 0.02; // the body's axis, behind the start of the zone
  const arm = reach + 0.02 - roller; // from the head's axis to the roller's: the roller ends at the far end of the zone
  const yaw = contact ? swing : 0;
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const lever: Piece = piece('arm', box([arm, 0.012, 0.016], 0.002), [x + (arm / 2) * c, 0.005, (-arm / 2) * s], 'steel', true, yaw);
  lever.q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)]; // the lever turns about its pivot at the head
  const flag: Piece = piece('flag', box([0.026, 0.01, 0.026], 0.002), [x + arm * c, 0.016, -arm * s], 'mark', true, yaw);
  flag.q = lever.q;
  return [
    piece('body', box([0.04, 0.06, 0.052], 0.003), [x, -0.04, 0], 'housing'),
    piece('bezel', box([0.038, 0.032, 0.056], 0.002), [x, -0.036, 0], lit(contact)),
    piece('head', rod(0.015, 0.028, 'y'), [x, 0, 0], 'collar'),
    piece('lamp', box([0.038, 0.02, 0.048], 0.003), [x, 0.023, 0], lit(contact)),
    lever,
    piece('roller', rod(roller, 0.022, 'y'), [x + arm * c, 0, -arm * s], 'rubber'),
    flag,
    ...stand(context.mount, x, x - 0.02, -0.07, floor),
    ...(context.parts
      ? [
          ...sensorCable(context.mount, { x, under: -0.07, rear: [x - 0.02, -0.044] }, floor, side, 0.12),
          ...sensorTag(view, context, { under: -0.07, seat: [x - 0.004, 0.032] }, floor, side),
        ]
      : []),
  ];
}

export const SENSORS: ModelFamily = {
  sensor: sensorModel,
  'light-array': lightArrayModel,
  scale: scaleModel,
  'vision-sensor': visionModel,
  'limit-switch': limitSwitchModel,
};
