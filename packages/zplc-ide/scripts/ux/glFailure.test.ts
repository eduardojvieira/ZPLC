import { describe, expect, test } from 'bun:test';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { glFailure, lessonNeedsGl, plan } from './capture';
import { parseScreens } from './manifest';

describe('a 3D surface is never captured without its 3D view (UXV-003)', () => {
  test('UXV-003 a planned GL surface with no canvas fails, and names the surface and what the screen says', () => {
    const text = 'Failed to fetch dynamically imported module: http://x/PlantCanvas.tsx';
    const message = glFailure('editor.plant', { hasCanvas: false, alerts: [], text });
    expect(message).toStartWith('the 3D canvas');
    expect(message).toContain('editor.plant');
    expect(message).toContain('Failed to fetch dynamically imported module');
  });

  test('UXV-003 a canvas next to an error state fails too, with the text of the alert', () => {
    const message = glFailure('plant.operate', { hasCanvas: true, alerts: ['The 3D view could not start'], text: 'Operate' });
    expect(message).toContain('plant.operate');
    expect(message).toContain('The 3D view could not start');
  });

  test('UXV-003 no canvas and nothing to read still fails a GL surface', () => {
    expect(glFailure('plant.chooser', { hasCanvas: false, alerts: [], text: '' })).toContain('plant.chooser');
  });

  test('UXV-003 a GL surface with its canvas and no error, and a surface without 3D, are fine', () => {
    expect(glFailure('editor.plant', { hasCanvas: true, alerts: [], text: 'Waiting for Run' })).toBeNull();
    expect(glFailure('shell.welcome', { hasCanvas: false, alerts: [], text: 'Failed to fetch dynamically imported module' })).toBeNull();
  });
});

describe('the lessons whose exercise opens the 3D view, and the view without WebGL 2 (UXV-003, VIS-006)', () => {
  test('UXV-003 a lesson with a scene is captured in the launch with software GL; one without is not', () => {
    expect(lessonNeedsGl({ scene: 'belt.scene.json' })).toBe(true);
    expect(lessonNeedsGl({ scene: null })).toBe(false);
    expect(lessonNeedsGl({})).toBe(false);
  });

  test('UXV-003 an empty live region (role alert with no text) is not an error next to the canvas', () => {
    expect(glFailure('lesson.plant-build-belt-scene', { hasCanvas: true, alerts: ['', ''], text: 'Objective' }, true)).toBeNull();
  });

  test('UXV-003 a lesson page that shows the 3D view fails without its canvas, as a 3D surface does', () => {
    expect(
      glFailure('lesson.plant-build-belt-scene', { hasCanvas: false, alerts: ['WebGL 2 is not available'], text: '' }, true),
    ).toContain('WebGL 2 is not available');
    expect(glFailure('lesson.plant-build-belt-scene', { hasCanvas: true, alerts: [], text: '' }, true)).toBeNull();
  });

  test('VIS-006 the plant document without WebGL 2 is its own state, taken without software GL and without the canvas check', () => {
    const surfaces = parseScreens(
      readFileSync(join(import.meta.dir, '..', '..', '..', '..', 'specs', '014-zplc-2-1-release-quality', 'screens.md'), 'utf8'),
    );
    const entry = plan(surfaces).reached.find((candidate) => candidate.surface.id === 'editor.plant' && candidate.noGl);
    expect(entry?.state).toBe('unavailable (no WebGL 2)');
    expect(entry?.command).toBe('view.plant');
    expect(entry?.marker).toContain('data-plant-failure');
    expect(entry?.marker).toContain('unavailable');
  });
});
