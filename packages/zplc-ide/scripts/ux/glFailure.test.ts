import { describe, expect, test } from 'bun:test';

import { glFailure } from './capture';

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
