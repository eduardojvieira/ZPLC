/**
 * Where the 3D view's camera draws the whole scene (UXV-004 "a 3D scene not held whole by its opening camera"): the points of
 * everything the plant's snapshot draws (geometry.ts drawnPoints, what the view fits its camera to),
 * projected through the view's camera (camera.ts: its eye, axes and shift, the vertical field of view, the canvas's aspect)
 * onto the canvas. The capture takes it after the picture, with the camera of the picture, and the framing detector judges it.
 */
import type { Vec3 } from '../../src/plant/contracts';
import type { ViewAxes } from '../../src/plant/view/camera';
import type { Rect } from './measurement';

/** The box on the page, in CSS pixels, that the scene's points project to; self-contained, it also runs in the page as source. */
export function projectedScene(axes: ViewAxes, points: readonly Vec3[], canvas: Rect, fovDeg: number): Rect {
  const { eye, r, u, f, shift } = axes;
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const tanH = tanV * (canvas.width / canvas.height);
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const point of points) {
    const v = [point[0] - eye[0]!, point[1] - eye[1]!, point[2] - eye[2]!];
    const depth = dot(v, f);
    // a point at or behind the camera's near plane (0.1 m, renderer.ts) is not drawn: the scene is not held whole
    if (depth <= 0.1)
      return { x: canvas.x - canvas.width, y: canvas.y - canvas.height, width: canvas.width * 3, height: canvas.height * 3 };
    const px = canvas.x + ((dot(v, r) / (depth * tanH) + 1) / 2) * canvas.width;
    const py = canvas.y + ((1 - (dot(v, u) / depth + shift) / tanV) / 2) * canvas.height;
    [left, top, right, bottom] = [Math.min(left, px), Math.min(top, py), Math.max(right, px), Math.max(bottom, py)];
  }
  const round = (value: number) => Math.round(value * 100) / 100;
  return { x: round(left), y: round(top), width: round(right - left), height: round(bottom - top) };
}

/**
 * Runs in the page: for each shown 3D canvas, the live renderer's camera and the snapshot it draws (read from the props and refs of
 * the React component that owns the canvas, PlantCanvas; before the plant has published one, the first snapshot of its scene, the
 * one the view fits its opening camera to), projected with `projectedScene`, written to `data-plant-scene-bounds`, which
 * measurement.ts reads. It answers why a canvas could not be measured, one line each; empty when every one was.
 */
export const SCENE_BOUNDS = `(async () => {
  const [{ FOV_DEG, viewAxes }, { drawnPoints }] = await Promise.all([
    import('/src/plant/view/camera.ts'),
    import('/src/plant/view/geometry.ts'),
  ]);
  const project = ${projectedScene.toString()};
  const why = [];
  for (const canvas of document.querySelectorAll('[data-plant-canvas]')) {
    // the bounds of an earlier measure of a reused canvas: gone unless this measure writes them again
    canvas.removeAttribute('data-plant-scene-bounds');
    const fiberKey = Object.keys(canvas).find((key) => key.startsWith('__reactFiber$'));
    let renderer = null;
    let props = null;
    for (let fiber = fiberKey ? canvas[fiberKey] : null; fiber && !(renderer && props); fiber = fiber.return) {
      const own = fiber.memoizedProps;
      if (!props && own && own.feed && typeof own.feed.latest === 'function') props = own;
      for (let hook = fiber.memoizedState; hook && !renderer && typeof hook === 'object' && 'next' in hook; hook = hook.next) {
        const held = hook.memoizedState && hook.memoizedState.current;
        if (held && typeof held.cameraState === 'function') renderer = held;
      }
    }
    if (!renderer || !props) {
      why.push(fiberKey ? (renderer ? 'no plant feed' : 'no live renderer') : 'no React fiber on the canvas');
      continue;
    }
    let snapshot = props.feed.latest();
    if (!snapshot && props.scene) {
      const { createPlantCore } = await import('/src/plant/core/plantCore.ts');
      const core = await createPlantCore(props.scene);
      snapshot = core.snapshot();
      if (typeof core.dispose === 'function') core.dispose();
    }
    const box = canvas.getBoundingClientRect();
    // a canvas with no size is not shown (a reading behind the lesson's document): measurement.ts gives it no scene
    if (box.width <= 0 || box.height <= 0) continue;
    if (!snapshot) {
      why.push('no snapshot of the plant');
      continue;
    }
    // an empty floor (a lesson that builds its scene) draws nothing: written as null, nothing to hold
    const points = drawnPoints(snapshot);
    const rect = { x: box.x, y: box.y, width: box.width, height: box.height };
    const drawn = points.length > 0 ? project(viewAxes(renderer.cameraState()), points, rect, FOV_DEG) : null;
    canvas.setAttribute('data-plant-scene-bounds', JSON.stringify(drawn));
  }
  return why;
})()`;
