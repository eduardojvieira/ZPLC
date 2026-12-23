import type { CameraPreset, Vec3 } from '../contracts';

/** Orbit camera state. Angles in degrees: azimuth around Y, polar from the vertical. */
export interface CameraState {
  target: Vec3;
  azimuthDeg: number;
  polarDeg: number;
  distance: number;
}

export const POLAR_MIN_DEG = 5;
export const POLAR_MAX_DEG = 85;
export const DISTANCE_MIN = 0.5;
export const DISTANCE_MAX = 200;

/**
 * The vertical field of view of the plant camera, in degrees. At 45 the near corner of a machine that fills the picture grows out of
 * proportion; narrower than 30, the floor behind it is all there is to see of the hall.
 */
export const FOV_DEG = 32;
/** The share of each half-frame that stays empty around the scene after a fit. */
const FIT_MARGIN = 0.1;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const RAD = Math.PI / 180;

function bounded(s: CameraState): CameraState {
  return {
    ...s,
    polarDeg: clamp(s.polarDeg, POLAR_MIN_DEG, POLAR_MAX_DEG),
    distance: clamp(s.distance, DISTANCE_MIN, DISTANCE_MAX),
  };
}

/** The state that places the camera at `position` looking at `target`. */
export function cameraFromPreset(preset: CameraPreset): CameraState {
  const [px, py, pz] = preset.position;
  const [tx, ty, tz] = preset.target;
  const dx = px - tx;
  const dy = py - ty;
  const dz = pz - tz;
  const distance = Math.hypot(dx, dy, dz) || 1;
  return bounded({
    target: preset.target,
    azimuthDeg: Math.atan2(dx, dz) / RAD,
    polarDeg: Math.acos(clamp(dy / distance, -1, 1)) / RAD,
    distance,
  });
}

/**
 * The lowest a first view may look from (S3-10): polar at most 62°, the catalogue's angle. At 90° less half the field of view
 * (67.5°) the fitted picture still showed a band of sky, so the cap keeps the horizon out with room to spare. A scene whose first
 * preset looks lower opens raised to it, keeping the preset's azimuth; the scene file is not changed.
 */
export const FIRST_VIEW_POLAR_MAX_DEG = 62;

/** The state a scene opens with: its first preset, raised so the picture shows the plant and not the horizon. */
export function firstViewCamera(preset: CameraPreset): CameraState {
  const s = cameraFromPreset(preset);
  return { ...s, polarDeg: Math.min(s.polarDeg, FIRST_VIEW_POLAR_MAX_DEG) };
}

export function cameraPosition(s: CameraState): Vec3 {
  const az = s.azimuthDeg * RAD;
  const po = s.polarDeg * RAD;
  const flat = s.distance * Math.sin(po);
  return [s.target[0] + flat * Math.sin(az), s.target[1] + s.distance * Math.cos(po), s.target[2] + flat * Math.cos(az)];
}

/**
 * How far down a view may look (degrees) with its lens level, and from where on the lens simply points at the target. A lens that is
 * tilted makes every column of the hall lean towards the middle of the picture; one that stays level and is shifted down instead, as
 * for a photograph of a building, keeps what is upright upright. Seen from high above there is nothing upright to keep.
 */
const LEVEL_TO_DEG = 32;
const TILTED_FROM_DEG = 55;

/** The eye, the axes of its lens (`r` to the right of the picture, `u` up, `f` into it) and how far below them the picture is centred. */
export interface ViewAxes {
  eye: Vec3;
  r: Vec3;
  u: Vec3;
  f: Vec3;
  /** The tangent of the angle from the axis down to the target, which is in the middle of the picture. */
  shift: number;
}

export function viewAxes(s: CameraState): ViewAxes {
  const az = s.azimuthDeg * RAD;
  const downDeg = 90 - s.polarDeg;
  const k = clamp((downDeg - LEVEL_TO_DEG) / (TILTED_FROM_DEG - LEVEL_TO_DEG), 0, 1);
  const tilt = downDeg * k * k * (3 - 2 * k) * RAD;
  return {
    eye: cameraPosition(s),
    r: [Math.cos(az), 0, -Math.sin(az)],
    u: [-Math.sin(tilt) * Math.sin(az), Math.cos(tilt), -Math.sin(tilt) * Math.cos(az)],
    f: [-Math.cos(tilt) * Math.sin(az), -Math.sin(tilt), -Math.cos(tilt) * Math.cos(az)],
    shift: Math.tan(downDeg * RAD - tilt),
  };
}

/** What `aimCamera` needs of a three.js perspective camera. */
interface Aimed {
  position: { set(x: number, y: number, z: number): unknown };
  lookAt(x: number, y: number, z: number): void;
  setViewOffset(fullWidth: number, fullHeight: number, x: number, y: number, width: number, height: number): void;
}

/** Puts a three.js camera with the field of view of the plant where `state` says, for a picture of `width` by `height`. */
export function aimCamera(camera: Aimed, state: CameraState, width: number, height: number): void {
  const { eye, f, shift } = viewAxes(state);
  camera.position.set(...eye);
  camera.lookAt(eye[0] + f[0], eye[1] + f[1], eye[2] + f[2]);
  camera.setViewOffset(width, height, 0, (shift / (2 * Math.tan((FOV_DEG * RAD) / 2))) * height, width, height);
}

export interface Bounds {
  min: Vec3;
  max: Vec3;
}

export const boxCorners = ({ min, max }: Bounds): Vec3[] =>
  [min[0], max[0]].flatMap((x) => [min[1], max[1]].flatMap((y) => [min[2], max[2]].map((z): Vec3 => [x, y, z])));

/**
 * The camera that shows all of `what` (the points of what is drawn, or a box) on a panel of `aspect` (width over height), seen from the
 * direction of `from`: as near as it can stand with every point inside the picture and a small margin, and the picture of the points in
 * the middle of the panel. It turns about the point of its axis that is as deep as the middle of the points. Distance is limited like
 * any other camera, so a very large scene is cut rather than lost to the far plane.
 */
export function fitCamera(from: CameraState, what: Bounds | readonly Vec3[], aspect: number, margin = FIT_MARGIN): CameraState {
  const points = 'min' in what ? boxCorners(what) : what;
  if (points.length === 0) return bounded(from);
  const { r, u, f, shift } = viewAxes(bounded(from));
  const tanV = Math.tan((FOV_DEG * RAD) / 2) * (1 - margin);
  const tanH = tanV * (aspect > 0 ? aspect : 1);
  // Each side of the picture is a plane through the eye: how far the outermost point pushes each of the four outwards.
  let [right, left, top, bottom, near, far] = [-Infinity, -Infinity, -Infinity, -Infinity, Infinity, -Infinity];
  for (const p of points) {
    const x = p[0] * r[0] + p[1] * r[1] + p[2] * r[2];
    const y = p[0] * u[0] + p[1] * u[1] + p[2] * u[2];
    const z = p[0] * f[0] + p[1] * f[1] + p[2] * f[2];
    right = Math.max(right, x - tanH * z);
    left = Math.max(left, -x - tanH * z);
    top = Math.max(top, y - (tanV - shift) * z);
    bottom = Math.max(bottom, -y - (tanV + shift) * z);
    near = Math.min(near, z);
    far = Math.max(far, z);
  }
  const depth = Math.min(-(right + left) / (2 * tanH), -(top + bottom) / (2 * tanV), near - DISTANCE_MIN);
  const [x, y] = [(right - left) / 2, (top - bottom) / 2 - shift * depth];
  const eye = [0, 1, 2].map((i) => x * r[i]! + y * u[i]! + depth * f[i]!);
  // From the eye to the target the way is `f` and, for each metre of it, `shift` down the picture.
  const ahead = clamp((near + far) / 2 - depth, DISTANCE_MIN, DISTANCE_MAX);
  const target = [0, 1, 2].map((i) => eye[i]! + ahead * (f[i]! - shift * u[i]!)) as unknown as Vec3;
  return bounded({ ...from, target, distance: ahead * Math.hypot(1, shift) });
}

export function orbitCamera(s: CameraState, dxDeg: number, dyDeg: number): CameraState {
  return bounded({ ...s, azimuthDeg: s.azimuthDeg + dxDeg, polarDeg: s.polarDeg + dyDeg });
}

/** Pan on the ground plane, relative to the view: dx to the right, dz forward (away from the camera). */
export function panCamera(s: CameraState, dx: number, dz: number): CameraState {
  const az = s.azimuthDeg * RAD;
  const rightX = Math.cos(az);
  const rightZ = -Math.sin(az);
  const fwdX = -Math.sin(az);
  const fwdZ = -Math.cos(az);
  return {
    ...s,
    target: [s.target[0] + rightX * dx + fwdX * dz, s.target[1], s.target[2] + rightZ * dx + fwdZ * dz],
  };
}

/** `factor` above 1 zooms in. */
export function zoomCamera(s: CameraState, factor: number): CameraState {
  return bounded({ ...s, distance: s.distance / (factor > 0 ? factor : 1) });
}

export type CameraKeyAction =
  { kind: 'orbit'; dxDeg: number; dyDeg: number } | { kind: 'zoom'; factor: number } | { kind: 'pan'; dx: number; dz: number };

/** Keyboard equivalent of mouse control (VIS-002): arrows orbit, + and - zoom, WASD pan; Shift takes bigger steps. */
export function cameraKeyAction(key: string, shift: boolean): CameraKeyAction | null {
  const orbit = shift ? 15 : 5;
  const pan = shift ? 2 : 0.5;
  const zoom = shift ? 1.5 : 1.1;
  switch (key) {
    case 'ArrowLeft':
      return { kind: 'orbit', dxDeg: -orbit, dyDeg: 0 };
    case 'ArrowRight':
      return { kind: 'orbit', dxDeg: orbit, dyDeg: 0 };
    case 'ArrowUp':
      return { kind: 'orbit', dxDeg: 0, dyDeg: -orbit };
    case 'ArrowDown':
      return { kind: 'orbit', dxDeg: 0, dyDeg: orbit };
    case '+':
    case '=':
      return { kind: 'zoom', factor: zoom };
    case '-':
    case '_':
      return { kind: 'zoom', factor: 1 / zoom };
    case 'w':
    case 'W':
      return { kind: 'pan', dx: 0, dz: pan };
    case 's':
    case 'S':
      return { kind: 'pan', dx: 0, dz: -pan };
    case 'a':
    case 'A':
      return { kind: 'pan', dx: -pan, dz: 0 };
    case 'd':
    case 'D':
      return { kind: 'pan', dx: pan, dz: 0 };
    default:
      return null;
  }
}
