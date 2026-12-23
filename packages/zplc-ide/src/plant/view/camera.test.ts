import { describe, expect, it } from 'bun:test';
import { PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import { pointerToGround } from '../editor/pointer';
import {
  aimCamera,
  boxCorners,
  cameraFromPreset,
  cameraKeyAction,
  cameraPosition,
  fitCamera,
  FOV_DEG,
  orbitCamera,
  panCamera,
  zoomCamera,
  type CameraState,
  DISTANCE_MAX,
  DISTANCE_MIN,
  POLAR_MAX_DEG,
  POLAR_MIN_DEG,
} from './camera';

const base = cameraFromPreset({ name: 'a', position: [0, 5, 5], target: [0, 0, 0] });

describe('camera', () => {
  it('VIS-002 orbit, pan and zoom are bounded and keyboard-equivalent', () => {
    expect(orbitCamera(base, 0, 500).polarDeg).toBe(POLAR_MAX_DEG);
    expect(orbitCamera(base, 0, -500).polarDeg).toBe(POLAR_MIN_DEG);
    expect(orbitCamera(base, 30, 0).azimuthDeg).toBeCloseTo(base.azimuthDeg + 30);
    expect(zoomCamera(base, 1e6).distance).toBe(DISTANCE_MIN);
    expect(zoomCamera(base, 1e-6).distance).toBe(DISTANCE_MAX);
    expect(zoomCamera(base, 2).distance).toBeCloseTo(base.distance / 2);
    // Camera at +Z looking at the origin: forward is -Z, right is +X.
    const p = panCamera({ ...base, azimuthDeg: 0 }, 1, 2);
    expect(p.target[0]).toBeCloseTo(1);
    expect(p.target[2]).toBeCloseTo(-2);
    expect(p.target[1]).toBe(0);

    expect(cameraKeyAction('ArrowLeft', false)).toEqual({ kind: 'orbit', dxDeg: -5, dyDeg: 0 });
    expect(cameraKeyAction('ArrowDown', true)).toEqual({ kind: 'orbit', dxDeg: 0, dyDeg: 15 });
    expect(cameraKeyAction('+', false)).toMatchObject({ kind: 'zoom' });
    const zin = cameraKeyAction('+', false);
    const zout = cameraKeyAction('-', false);
    expect(zin?.kind === 'zoom' && zin.factor > 1).toBe(true);
    expect(zout?.kind === 'zoom' && zout.factor < 1).toBe(true);
    expect(cameraKeyAction('w', false)).toEqual({ kind: 'pan', dx: 0, dz: 0.5 });
    expect(cameraKeyAction('A', true)).toEqual({ kind: 'pan', dx: -2, dz: 0 });
    expect(cameraKeyAction('q', false)).toBeNull();
  });

  it('VIS-002 a scene preset moves the camera to its named position', () => {
    const s = cameraFromPreset({ name: 'side', position: [3, 4, 5], target: [1, 0, 1] });
    const pos = cameraPosition(s);
    expect(pos[0]).toBeCloseTo(3);
    expect(pos[1]).toBeCloseTo(4);
    expect(pos[2]).toBeCloseTo(5);
    expect(s.target).toEqual([1, 0, 1]);
  });

  it('VIS-002 a preset straight above the target is held inside the polar bounds', () => {
    expect(cameraFromPreset({ name: 'top', position: [0, 10, 0], target: [0, 0, 0] }).polarDeg).toBe(POLAR_MIN_DEG);
  });
});

/** The picture of three.js itself, as x and y from -1 to 1. */
function picture(state: CameraState, width: number, height: number): (p: readonly [number, number, number]) => [number, number] {
  const camera = new PerspectiveCamera(FOV_DEG, 1, 0.1, 1000);
  aimCamera(camera, state, width, height);
  camera.updateMatrixWorld();
  return (p) => {
    const v = new Vector3(...p).project(camera);
    return [v.x, v.y];
  };
}

describe('PL-05 the lens', () => {
  const box = { min: [-2, 0, -1], max: [3, 1.7, 1.5] } as const;
  const from = (polarDeg: number, azimuthDeg = 40): CameraState => ({ target: [0, 0, 0], azimuthDeg, polarDeg, distance: 8 });

  it('has the target in the middle of the picture, however it looks at it', () => {
    for (const polarDeg of [5, 30, 45, 57, 60, 70, 85]) {
      const state = { ...from(polarDeg), target: [1, 0.5, -2] as const };
      const [x, y] = picture(state, 1600, 900)([1, 0.5, -2]);
      expect([polarDeg, Math.abs(x) < 1e-6 && Math.abs(y) < 1e-6]).toEqual([polarDeg, true]);
    }
  });

  it('a column at the side of an opening view stands upright', () => {
    for (const polarDeg of [60, 65, 70, 75])
      for (const [width, height] of [
        [1600, 900],
        [500, 640],
      ] as const) {
        const at = picture(from(polarDeg), width, height);
        for (const foot of [
          [-6, 0, -9],
          [9, 0, -4],
          [3, 0, 1],
        ] as const) {
          const [[x0], [x1]] = [at(foot), at([foot[0], 2, foot[2]])];
          expect(Math.abs(x1 - x0)).toBeLessThan(1e-6);
        }
      }
  });

  it('goes over to a lens that points at the target without a jump, on the way to a view from above', () => {
    const middle = (polarDeg: number) => picture(from(polarDeg), 1600, 900)([1, 1, 1]);
    for (let polar = 5; polar < 85; polar += 0.5) {
      const [a, b] = [middle(polar), middle(polar + 0.5)];
      expect([polar, Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.02]).toEqual([polar, true]);
    }
  });

  it('fits what it is given: every point is in the picture, in the middle of it, and reaches the margin on two opposite sides', () => {
    for (const polarDeg of [20, 45, 60, 70])
      for (const [width, height] of [
        [1600, 900],
        [500, 640],
      ] as const) {
        const points = boxCorners({ min: [...box.min], max: [...box.max] });
        const at = picture(fitCamera(from(polarDeg), points, width / height), width, height);
        const [xs, ys] = [points.map((p) => at(p)[0]), points.map((p) => at(p)[1])];
        const [w, h] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
        expect(Math.max(...xs.map(Math.abs), ...ys.map(Math.abs))).toBeLessThan(0.901);
        expect(Math.max(w, h)).toBeCloseTo(1.8, 5);
        for (const all of [xs, ys]) expect(Math.abs(Math.max(...all) + Math.min(...all)) / 2).toBeLessThan(0.15); // in the middle
      }
  });

  it('a pointer meets the same thing whoever asks: the ray that picks a part, the ground a part is dragged on, and the marks drawn', () => {
    for (const polarDeg of [30, 45, 60, 70, 80])
      for (const ndc of [
        [0, 0],
        [-0.7, -0.6],
        [0.8, -0.2],
        [0.3, 0.1],
      ] as const) {
        const [width, height] = [1200, 700];
        const state: CameraState = { ...from(polarDeg, -115), target: [1, 0, 2] };
        const camera = new PerspectiveCamera(FOV_DEG, 1, 0.1, 1000);
        aimCamera(camera, state, width, height);
        camera.updateMatrixWorld();
        const raycaster = new Raycaster();
        raycaster.setFromCamera(new Vector2(...ndc), camera);
        const { origin, direction } = raycaster.ray;
        const ground = origin.clone().addScaledVector(direction, -origin.y / direction.y);
        const dragged = pointerToGround(ndc, state, width / height)!;
        expect(ground.distanceTo(new Vector3(...dragged))).toBeLessThan(1e-6);
        const [x, y] = picture(state, width, height)(dragged);
        expect(Math.hypot(x - ndc[0], y - ndc[1])).toBeLessThan(1e-6);
      }
  });
});
