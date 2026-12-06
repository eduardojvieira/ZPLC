import { describe, expect, it } from 'bun:test';

import { VOLATILE, volatileStyleFor } from './capture';
import { ROUTES, STEADY_PAUSE } from './routes';

const route = (surface: string, state: string) => ROUTES.find((r) => r.surface === surface && r.state === state);
const order = (surface: string, state: string) => ROUTES.findIndex((r) => r.surface === surface && r.state === state);

describe('UXV-003 the running pictures are the same picture twice', () => {
  it('hides the counters that move with time in the simulation and lesson launches only', () => {
    for (const selector of ['[data-output-hidden]', '[data-plant-scans]', '[data-signal="value"] text', 'text[data-signal="value"]'])
      expect(VOLATILE).toContain(selector);
    expect(volatileStyleFor('simulation')).toBe(VOLATILE);
    expect(volatileStyleFor('lesson')).toBe(VOLATILE);
    expect(volatileStyleFor('main')).toBe('');
  });

  it('pauses in the off phase of the blinker before the online values, and resumes until the pause lands there', () => {
    expect(STEADY_PAUSE).toContain("run('debug.pause')");
    expect(STEADY_PAUSE).toContain("run('debug.run')");
    expect(STEADY_PAUSE).toContain('LED_OUTPUT');
    expect(route('editor.ld', 'online values')?.script).toContain(STEADY_PAUSE);
    expect(route('shell.commandBar', 'paused')?.script).toContain(STEADY_PAUSE);
    expect(order('editor.ld', 'online values')).toBeLessThan(order('plant.faceplate', 'live'));
    expect(order('plant.faceplate', 'live')).toBeLessThan(order('shell.commandBar', 'paused'));
  });

  it('shows no editor with online values while the run is pictured running', () => {
    expect(route('shell.commandBar', 'running')?.script).toContain("run('project.settings')");
    expect(order('shell.status', 'running')).toBeLessThan(order('editor.ld', 'online values'));
  });
});
