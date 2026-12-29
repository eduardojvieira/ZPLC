/**
 * The view a scene opens with (PL-05): three quarters, from the height of a standing person or a little above, from the side that hides
 * the fewest sensors and controls. It is computed from what the scene draws, so the scene files do not change. Pure.
 */
import type { BodyPose, CameraPreset, PartView, Vec3 } from '../contracts';
import { cameraFromPreset, cameraPosition, fitCamera, FOV_DEG, viewAxes, type Bounds, type CameraState } from './camera';
import { crateBoxes, drawnPoints } from './geometry';
import { HALL, hallSize } from './hall';
import { contextOf, partModel, pieceExtent, rotate, viewContextOf, type Piece } from './models';
import { isStand, OPERATOR } from './models/operator';
import { TRAVELS } from './models/pneumatics';
import { SENSORS } from './models/sensors';

/** How far off the front of the scene the camera stands, and how far down it looks from (degrees from the vertical). */
const TURNS = [30, 40, 50] as const;
const POLARS = [75, 70, 67.5, 65, 60] as const;
/** The height a standing person looks from, in metres. */
export const STANDING_M = 1.7;
/** Two sides hide as much when their counts differ by less than this many devices: then the nicer picture is chosen. */
const SAME = 0.15;
/** A box on a belt hides what is behind it for part of the time. */
const PASSING = 0.35;
const PASSING_HEIGHT_M = 0.3;

/** How far to the side of the eye the key light stands (degrees), and how high: its direction has this rise for a flat run of 1. */
const SUN_TURN = 50;
const SUN_RISE = 1.2;

/**
 * Where the key light of a scene comes from: over a shoulder of who looks at the opening view, on the side that lights the long side of
 * the machine they see, so that the view opens on lit faces and the shadows fall behind them.
 */
export function sunDirection(opening: CameraState, { min, max }: Bounds): Vec3 {
  const across = max[0] - min[0] >= max[2] - min[2] ? Math.cos : Math.sin; // the way the long side faces: along z, or along x
  const [left, right] = [-SUN_TURN, SUN_TURN].map((turn) => ((opening.azimuthDeg + turn) * Math.PI) / 180) as [number, number];
  const towards = Math.sign(across((opening.azimuthDeg * Math.PI) / 180)) || 1;
  const az = across(left) * towards > across(right) * towards ? left : right;
  return [Math.sin(az), SUN_RISE, Math.cos(az)];
}

interface Occluder {
  id: string;
  min: Vec3;
  max: Vec3;
  weight: number;
}
interface Target {
  id: string;
  points: Vec3[];
  /** Where a person who uses the control stands, seen from it; null for a sensor. */
  facing: Vec3 | null;
  /** The way a reading looks that is on one face of the part, which tells nothing from behind. */
  face: Vec3 | null;
  /** What hides this one only: the walls of a crate, for its inside. */
  walls?: Occluder[];
}
/** A scene, with the strokes of what moves and the places where its crates are filled when they are known (rehearsal.ts). */
interface Seen {
  parts: readonly PartView[];
  items: readonly BodyPose[];
  crates?: readonly BodyPose[];
  strokes?: readonly PartView[];
}
/** The parts that say a number on their front. */
const READ: ReadonlySet<string> = new Set(['scale', 'numeric-display', 'vision-sensor']);
/** The controls that a person puts a hand on: the lights and the displays are only looked at. */
const OPERATED: ReadonlySet<string> = new Set(['push-button', 'selector-switch', 'emergency-stop', 'potentiometer']);
/** The name of one of those is worth this many of the others: a person has to find it to do anything. */
const OPERATED_NAME = 4;

/** The pieces of a part that are light or paint, not a body. */
export const LIGHT = /^(beam|dash|field|edge|mark|corner|tag)/;
const HOLDER = /^(bracket|bolt|post|base|clamp|cable|plug|arm|reflector|screw|lid|legend|gland|conduit)/;

/** What the scene draws, as boxes that can hide things, and the devices a person looks for: the heads of its sensors and controls. */
function survey(snapshot: Seen): { occluders: Occluder[]; targets: Target[]; names: ReadonlyMap<string, readonly Piece[]> } {
  const occluders: Occluder[] = [];
  const targets: Target[] = [];
  const names = new Map<string, readonly Piece[]>();
  const place = (view: PartView, at: Vec3): Vec3 => {
    const r = rotate(view.pose.q, at);
    return [view.pose.p[0] + r[0], view.pose.p[1] + r[1], view.pose.p[2] + r[2]];
  };
  const solid = (id: string, view: PartView, centre: Vec3, half: Vec3, weight = 1): void => {
    const c = place(view, centre);
    const e = [0, 1, 2].map((i) =>
      [0, 1, 2].reduce(
        (sum, k) => sum + Math.abs(rotate(view.pose.q, k === 0 ? [half[0], 0, 0] : k === 1 ? [0, half[1], 0] : [0, 0, half[2]])[i]!),
        0,
      ),
    );
    occluders.push({
      id,
      min: c.map((v, i) => v - e[i]!) as unknown as Vec3,
      max: c.map((v, i) => v + e[i]!) as unknown as Vec3,
      weight,
    });
  };
  for (const view of snapshot.parts) {
    const pieces = partModel(view, viewContextOf(view, snapshot.parts));
    if (!pieces) {
      solid(view.id, view, [0, 0, 0], view.pose.size.map((s) => s / 2) as unknown as Vec3);
      continue;
    }
    // The plate of a sensor stands on the side of it that the picture is taken from; every other one is the same from everywhere.
    if (view.part !== 'sensor')
      names.set(
        view.id,
        pieces.filter(({ shape }) => shape.kind === 'text'),
      );
    for (const p of pieces) if (p.visible && !LIGHT.test(p.slot)) solid(view.id, view, p.at, pieceExtent(p));
    if (view.part === 'belt') {
      const [length, thickness, width] = view.pose.size;
      solid(view.id, view, [0, thickness / 2 + PASSING_HEIGHT_M / 2, 0], [length / 2, PASSING_HEIGHT_M / 2, width * 0.35], PASSING);
    }
    if (view.part === 'stacker-crane') {
      // Its fork out to each side: where it takes goods and hands them over is what a person watches. The pose follows the fork.
      const out = partModel({ ...view, state: { ...view.state, fraction: 1 } }, contextOf(view, snapshot.parts))!;
      const [stroke, half] = [pieceExtent(out.find((p) => p.slot === 'slide')!)[2] * 2, view.pose.size[2] / 2];
      const now = typeof view.state.fraction === 'number' ? view.state.fraction * stroke : 0;
      const along = [-1, 1].flatMap((side) => [stroke - half, stroke, stroke + half].map((z) => side * z - now));
      targets.push({ id: view.id, points: along.map((z) => place(view, [0, 0, z])), facing: null, face: null });
    }
    const isControl = Object.hasOwn(OPERATOR, view.part);
    if (!isControl && !Object.hasOwn(SENSORS, view.part)) continue;
    const shown = (p: Piece) =>
      p.visible && !LIGHT.test(p.slot) && !HOLDER.test(p.slot) && !isStand(p.slot) && !p.slot.startsWith('station-');
    const heads = pieces.filter(shown);
    const step = Math.max(1, Math.floor(heads.length / 8));
    targets.push({
      id: view.id,
      points: heads.filter((_, i) => i % step === 0).map((p) => place(view, [p.at[0], p.at[1] + pieceExtent(p)[1], p.at[2]])),
      facing: isControl ? rotate(view.pose.q, [0, 0, 1]) : null,
      face: READ.has(view.part) ? rotate(view.pose.q, [0, 0, 1]) : null,
    });
  }
  // The plate of a pusher is over the belt just while a person watches what the sensors there say: all along its stroke it is in the way.
  for (const view of snapshot.strokes ?? [])
    if (view.part === 'pusher')
      for (const p of partModel(view, contextOf(view, snapshot.parts)) ?? [])
        if (p.visible && TRAVELS.test(p.slot)) solid(view.id, view, p.at, pieceExtent(p));
  for (const item of snapshot.items) {
    const view = { pose: item } as unknown as PartView;
    solid(item.id, view, [0, 0, 0], item.size.map((s) => s / 2) as unknown as Vec3, PASSING);
  }
  for (const crate of snapshot.crates ?? []) {
    // The top of what heaps up in it, a quarter down from its rim: from too low its near wall hides all that falls into it.
    const [length, height, width] = crate.size;
    const at = (o: Vec3): Vec3 => rotate(crate.q, o).map((v, i) => v + crate.p[i]!) as unknown as Vec3;
    const spots = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((z) => at([(x * length) / 3, height / 4, (z * width) / 3])));
    const walls = crateBoxes(crate.size).map(({ centre, size }): Occluder => {
      const [c, half] = [at(centre), rotate(crate.q, size).map((v) => Math.abs(v) / 2)];
      return {
        id: crate.id,
        min: c.map((v, i) => v - half[i]!) as unknown as Vec3,
        max: c.map((v, i) => v + half[i]!) as unknown as Vec3,
        weight: 1,
      };
    });
    targets.push({ id: `${crate.id}-inside`, points: spots, facing: null, face: null, walls });
  }
  return { occluders, targets, names };
}

/**
 * Whether the segment from `a` to `b` passes through the box, or touches it. It is asked some hundred thousand times: it makes no array.
 */
function crosses(a: Vec3, b: Vec3, box: Occluder): boolean {
  let from = 0;
  let to = 1;
  for (let i = 0; i < 3; i++) {
    const at = a[i]!;
    const lo = box.min[i]!;
    const hi = box.max[i]!;
    const d = b[i]! - at;
    if (d < 1e-9 && d > -1e-9) {
      if (at < lo || at > hi) return false;
      continue;
    }
    const s = (lo - at) / d;
    const t = (hi - at) / d;
    const near = s < t ? s : t;
    const far = s < t ? t : s;
    if (near > from) from = near;
    if (far < to) to = far;
    if (from > to) return false;
  }
  return true;
}

/** How many sensors and controls cannot be seen from `eye`: a device half hidden counts as half. */
function hiddenFrom(eye: Vec3, { occluders, targets }: ReturnType<typeof survey>): number {
  let hidden = 0;
  for (const target of targets) {
    if (target.points.length === 0) continue;
    const { face, points } = target;
    if (face && face[0] * (eye[0] - points[0]![0]) + face[2] * (eye[2] - points[0]![2]) <= 0) {
      hidden += 1;
      continue;
    }
    let lost = 0;
    for (const point of target.points) {
      let most = 0;
      for (const box of target.walls ? [...target.walls, ...occluders] : occluders)
        if (box.weight > most && box.id !== target.id && crosses(eye, point, box)) most = box.weight;
      lost += most;
    }
    hidden += lost / target.points.length;
  }
  return hidden;
}

export const hiddenDevices = (camera: CameraState, snapshot: Seen): number => hiddenFrom(cameraPosition(camera), survey(snapshot));

/**
 * Every view the opening one is chosen from: three quarters on both ends of the two long sides of the scene, fitted to its machines. The
 * room of the goods over the belts only sets how far the chosen one stands (the renderer fits it again), never which side is the best.
 */
export function openingCandidates({ parts, items }: Seen, bounds: Bounds, aspect: number): CameraState[] {
  const points = drawnPoints({ parts, items }, viewContextOf);
  const [w, d] = [bounds.max[0] - bounds.min[0], bounds.max[2] - bounds.min[2]];
  const fronts = w >= d * 0.8 ? [0, 180] : [];
  if (d >= w * 0.8) fronts.push(90, -90);
  return fronts.flatMap((front) =>
    TURNS.flatMap((turn) =>
      [turn, -turn].flatMap((off) =>
        POLARS.map((polarDeg) => fitCamera({ target: [0, 0, 0], azimuthDeg: front + off, polarDeg, distance: 1 }, points, aspect)),
      ),
    ),
  );
}

/** The share of the top of the picture that looks past the floor of the hall, to its racks and walls, and not at bare floor (PL-04). */
export function hallSeen(camera: CameraState, { min, max }: Bounds, aspect: number): number {
  const { eye, r, u, f, shift } = viewAxes(camera);
  const [x, z] = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2];
  const front = hallSize(Math.max(max[0] - min[0], max[2] - min[2]) / 2, camera.distance) - HALL.racks;
  const tall = Math.tan((FOV_DEG * Math.PI) / 360);
  let seen = 0;
  for (let k = 0; k < 20; k++) {
    const across = ((k + 0.5) / 10 - 1) * tall * aspect;
    const way = ([0, 1, 2] as const).map((i) => f[i] + across * r[i] + (tall - shift) * u[i]) as [number, number, number];
    const t = way[1] < 0 ? -eye[1] / way[1] : Infinity;
    if (t === Infinity || Math.max(Math.abs(eye[0] + t * way[0] - x), Math.abs(eye[2] + t * way[2] - z)) > front) seen += 1;
  }
  return seen / 20;
}

/** The smallest letters of a name plate that are read at a glance: how wide a capital is drawn, for the height of the picture. */
const READABLE = 3.5 / 720;
/** A picture is nearly as nice as another when it costs this much more, or less (`cost` in `openingView`). */
const NEARLY = 0.6;

/** The names whose plate is read in the picture of `camera`: turned to it, near enough, and with no body in front. */
export function platesRead(camera: CameraState, snapshot: Seen, seen = survey(snapshot)): string[] {
  const { eye, f } = viewAxes(camera);
  const tall = 2 * Math.tan((FOV_DEG * Math.PI) / 360);
  const solids = seen.occluders.filter(({ weight }) => weight === 1);
  const read = (view: PartView, p: Piece): boolean => {
    if (p.shape.kind !== 'text') return false;
    const { text, height } = p.shape;
    const turned = (v: Vec3): Vec3 => rotate(view.pose.q, p.q ? rotate(p.q, v) : v);
    const middle = rotate(view.pose.q, p.at).map((v, i) => v + view.pose.p[i]!);
    const to = middle.map((v, i) => eye[i]! - v);
    const face = turned([0, 0, 1]);
    const straight = (face[0] * to[0]! + face[2] * to[2]!) / Math.hypot(to[0]!, to[2]!);
    const depth = -(to[0]! * f[0] + to[1]! * f[1] + to[2]! * f[2]);
    if ((height * straight) / (depth * tall) < READABLE) return false;
    return [-1, 0, 1].every((end) => {
      const along = turned([end * text.length * height * 0.3, 0, 0]);
      const at = middle.map((v, i) => v + along[i]!) as unknown as Vec3;
      return !solids.some((box) => box.id !== view.id && crosses(eye, at, box));
    });
  };
  const from: Vec3 = [eye[0] - camera.target[0], 0, eye[2] - camera.target[2]];
  const lettersOf = (view: PartView) => seen.names.get(view.id) ?? partModel(view, { ...contextOf(view, snapshot.parts), eye: from });
  return snapshot.parts.filter((view) => lettersOf(view)?.some((p) => read(view, p))).map(({ name }) => name);
}

/** The opening view of a scene on a panel of `aspect`; `authored` is its first preset, which decides between views that show as much. */
export function openingView(snapshot: Seen, bounds: Bounds, aspect: number, authored: CameraPreset | undefined): CameraState {
  const seen = survey(snapshot);
  const candidates = openingCandidates(snapshot, bounds, aspect).map((camera) => ({
    camera,
    hidden: hiddenFrom(cameraPosition(camera), seen),
  }));
  const fewest = Math.min(...candidates.map((c) => c.hidden));
  const nearest = Math.min(...candidates.map((c) => c.camera.distance));
  const from = authored ? cameraFromPreset(authored).azimuthDeg : 0;
  const controls = seen.targets.filter((t) => t.facing);
  const operated = new Set(snapshot.parts.filter(({ part }) => OPERATED.has(part)).map(({ name }) => name));
  /**
   * What makes one picture nicer than another that shows as much: large, from a person's height, with the sensors and controls near and
   * the controls turned to it, from the side the scene was drawn from, and with some of the hall over it.
   */
  const cost = (camera: CameraState): number => {
    const eye = cameraPosition(camera);
    const turn = Math.abs(((camera.azimuthDeg - from + 540) % 360) - 180);
    const [dx, dz] = [eye[0] - camera.target[0], eye[2] - camera.target[2]];
    const flat = Math.hypot(dx, dz) || 1;
    const heads = seen.targets.flatMap((t) => t.points);
    const near = heads.reduce((sum, p) => sum + Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]) / camera.distance - 1, 0);
    const away = controls.reduce((sum, { facing }) => sum + (1 - (facing![0] * dx + facing![2] * dz) / flat) / 2, 0);
    return (
      (camera.distance / nearest - 1) * 2 +
      Math.max((STANDING_M - eye[1]) * 1.2, (eye[1] - STANDING_M) * 0.3) +
      (heads.length > 0 ? (near / heads.length) * 2 : 0) +
      (controls.length > 0 ? (away / controls.length) * 0.3 : 0) +
      (turn / 180) * 0.2 +
      (1 - Math.min(1, hallSeen(camera, bounds, aspect) * 2)) * 0.6
    );
  };
  const equal = candidates
    .filter((c) => c.hidden <= fewest + SAME)
    .map(({ camera }) => {
      const names = platesRead(camera, snapshot, seen);
      return { camera, cost: cost(camera), read: names.reduce((sum, name) => sum + (operated.has(name) ? OPERATED_NAME : 1), 0) };
    })
    .sort((a, b) => a.cost - b.cost);
  // The nicest picture, but for one that lets three names in five be read, or fewer, that another nearly as nice does: a lesson calls
  // the devices by their names (PL-20). Then it is the nicest of those that let the most be read. One name more is not worth a turn.
  const nice = equal.filter((c) => c.cost <= equal[0]!.cost + NEARLY);
  const most = Math.max(...nice.map((c) => c.read));
  const plain = nice[0]!.read * 5 > most * 3 || most - nice[0]!.read < 2;
  return (plain ? nice[0] : nice.find((c) => c.read === most))!.camera;
}
