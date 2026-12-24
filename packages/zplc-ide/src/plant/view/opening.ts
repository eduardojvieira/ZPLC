/**
 * The view a scene opens with (PL-05): three quarters, from the height of a standing person or a little above, from the side that hides
 * the fewest sensors and controls. It is computed from what the scene draws, so the scene files do not change. Pure.
 */
import type { CameraPreset, PartView, PlantSnapshot, Vec3 } from '../contracts';
import { cameraFromPreset, cameraPosition, fitCamera, FOV_DEG, viewAxes, type Bounds, type CameraState } from './camera';
import { drawnPoints } from './geometry';
import { HALL, hallSize } from './hall';
import { contextOf, partModel, pieceExtent, rotate, type Piece } from './models';
import { isStand, OPERATOR } from './models/operator';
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
}
/** The parts that say a number on their front. */
const READ: ReadonlySet<string> = new Set(['scale', 'numeric-display', 'vision-sensor']);

/** The pieces of a part that are light or paint, not a body. */
export const LIGHT = /^(beam|dash|field|edge|mark|corner|tag)/;
const HOLDER = /^(bracket|bolt|post|base|clamp|cable|plug|arm|reflector|screw|lid|legend|gland|conduit)/;

/** What the scene draws, as boxes that can hide things, and the devices a person looks for: the heads of its sensors and controls. */
function survey(snapshot: Pick<PlantSnapshot, 'parts' | 'items'>): { occluders: Occluder[]; targets: Target[] } {
  const occluders: Occluder[] = [];
  const targets: Target[] = [];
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
    const pieces = partModel(view, contextOf(view, snapshot.parts));
    if (!pieces) {
      solid(view.id, view, [0, 0, 0], view.pose.size.map((s) => s / 2) as unknown as Vec3);
      continue;
    }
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
  for (const item of snapshot.items) {
    const view = { pose: item } as unknown as PartView;
    solid(item.id, view, [0, 0, 0], item.size.map((s) => s / 2) as unknown as Vec3, PASSING);
  }
  return { occluders, targets };
}

/** Whether the segment from `a` to `b` passes through the box. */
function crosses(a: Vec3, b: Vec3, { min, max }: Occluder): boolean {
  let [from, to] = [0, 1];
  for (let i = 0; i < 3; i++) {
    const d = b[i]! - a[i]!;
    if (Math.abs(d) < 1e-9) {
      if (a[i]! < min[i]! || a[i]! > max[i]!) return false;
      continue;
    }
    const [s, t] = [(min[i]! - a[i]!) / d, (max[i]! - a[i]!) / d];
    from = Math.max(from, Math.min(s, t));
    to = Math.min(to, Math.max(s, t));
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
      for (const box of occluders) if (box.weight > most && box.id !== target.id && crosses(eye, point, box)) most = box.weight;
      lost += most;
    }
    hidden += lost / target.points.length;
  }
  return hidden;
}

export const hiddenDevices = (camera: CameraState, snapshot: Pick<PlantSnapshot, 'parts' | 'items'>): number =>
  hiddenFrom(cameraPosition(camera), survey(snapshot));

/**
 * Every view the opening one is chosen from: three quarters on both ends of the two long sides of the scene, fitted to its machines. The
 * room of the goods over the belts only sets how far the chosen one stands (the renderer fits it again), never which side is the best.
 */
export function openingCandidates({ parts, items }: Pick<PlantSnapshot, 'parts' | 'items'>, bounds: Bounds, aspect: number): CameraState[] {
  const points = drawnPoints({ parts, items });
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

/** The opening view of a scene on a panel of `aspect`; `authored` is its first preset, which decides between views that show as much. */
export function openingView(
  snapshot: Pick<PlantSnapshot, 'parts' | 'items'>,
  bounds: Bounds,
  aspect: number,
  authored: CameraPreset | undefined,
): CameraState {
  const seen = survey(snapshot);
  const candidates = openingCandidates(snapshot, bounds, aspect).map((camera) => ({
    camera,
    hidden: hiddenFrom(cameraPosition(camera), seen),
  }));
  const fewest = Math.min(...candidates.map((c) => c.hidden));
  const nearest = Math.min(...candidates.map((c) => c.camera.distance));
  const from = authored ? cameraFromPreset(authored).azimuthDeg : 0;
  const controls = seen.targets.filter((t) => t.facing);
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
  return candidates
    .filter((c) => c.hidden <= fewest + SAME)
    .map((c) => ({ camera: c.camera, cost: cost(c.camera) }))
    .sort((a, b) => a.cost - b.cost)[0]!.camera;
}
