import { describe, expect, test } from 'bun:test';

import { boxCorners, FOV_DEG, fitCamera, viewAxes, type Bounds, type CameraState } from '../../src/plant/view/camera';
import { detectors } from './detectors';
import { captureRecord } from './manifest';
import { SCENE_BOUNDS, projectedScene } from './sceneBounds';
import type { Measurement } from './measurement';

const bounds: Bounds = { min: [-2, 0, -1], max: [2, 1.5, 1] };
const canvas = { x: 100, y: 50, width: 800, height: 450 };
const from: CameraState = { target: [0, 0, 0], azimuthDeg: 30, polarDeg: 55, distance: 10 };
const framing = (camera: CameraState) => {
  const measurement: Measurement = {
    viewport: { width: 1440, height: 900 },
    locale: 'en',
    elements: [],
    textOutOfBox: [],
    scene: { canvas, bounds: projectedScene(viewAxes(camera), boxCorners(bounds), canvas, FOV_DEG) },
  };
  return detectors.sceneFraming!(measurement, { en: {}, es: {} });
};

describe('the opening camera of a 3D view, measured where the scene is drawn (UXV-004)', () => {
  test('UXV-004 a scene its camera holds whole is no defect; a camera that cuts it is a scene-framing defect', () => {
    const fitted = fitCamera(from, bounds, canvas.width / canvas.height);
    const box = projectedScene(viewAxes(fitted), boxCorners(bounds), canvas, FOV_DEG);
    // the fitted camera draws the scene inside the canvas, around its centre
    expect(box.x).toBeGreaterThan(canvas.x);
    expect(box.x + box.width).toBeLessThan(canvas.x + canvas.width);
    expect(Math.abs(box.y + box.height / 2 - (canvas.y + canvas.height / 2))).toBeLessThan(canvas.height / 4);
    expect(framing(fitted)).toEqual([]);
    expect(framing({ ...fitted, distance: fitted.distance / 2 }).map((defect) => defect.kind)).toEqual(['scene-framing']);
    // a corner behind the camera is not drawn in the canvas at all
    expect(framing({ ...fitted, distance: 0.5 }).map((defect) => defect.kind)).toEqual(['scene-framing']);
    // an empty floor (a lesson that builds its scene) has nothing to cut: measured, no defect
    const empty: Measurement = {
      viewport: { width: 1440, height: 900 },
      locale: 'en',
      elements: [],
      textOutOfBox: [],
      scene: { canvas, bounds: null },
    };
    expect(detectors.sceneFraming!(empty, { en: {}, es: {} })).toEqual([]);
    const condition = { width: 1440, height: 900, theme: 'light', locale: 'en', density: 'comfortable' } as const;
    expect(captureRecord('plant--empty--1440x900-light-en', 'editor.plant', 'empty', condition, empty).measures.scene).toBe('empty');
    // the page runs the same projection as source
    expect(() => new Function(`return ${SCENE_BOUNDS}`)).not.toThrow();
  });
});
