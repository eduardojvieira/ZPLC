import { describe, expect, test } from 'bun:test';

import { electronFlags, runSteady } from './launch';

const options = { port: 3000, cdpPort: 9222, profile: '/tmp/profile' };

describe('the plant capture window (F-073)', () => {
  test('on Linux the window opens on the X display of xvfb-run, not on a Wayland session the environment names', () => {
    for (const gpu of [false, true]) expect(electronFlags(gpu, { ...options, platform: 'linux' })).toContain('--ozone-platform=x11');
  });

  test('on macOS and Windows no ozone platform is named', () => {
    for (const platform of ['darwin', 'win32'] as const)
      expect(electronFlags(false, { ...options, platform }).some((flag) => flag.startsWith('--ozone-platform'))).toBe(false);
  });
});

describe('a task of the plant capture on a host whose network changes', () => {
  /** A page whose task fails `times` times, and what it logs when it does. */
  async function run(times: number, logged: string, fresh = false) {
    const page = { errors: ['an older net::ERR_NETWORK_CHANGED'] };
    const notes: string[] = [];
    let [tries, reloads] = [0, 0];
    const task = async () => {
      if (++tries > times) return 'measured';
      page.errors.push(logged);
      throw new Error('Failed to fetch dynamically imported module');
    };
    const result = await runSteady(
      page,
      async () => void reloads++,
      task,
      (line) => notes.push(line),
      fresh,
    ).catch((e: Error) => e.message);
    return { result, tries, reloads, notes: notes.length };
  }
  const lost = 'Failed to load resource: net::ERR_NETWORK_CHANGED';

  test('a task that lost its modules is started again on a new page, and it says so', async () => {
    expect(await run(0, lost, true)).toEqual({ result: 'measured', tries: 1, reloads: 1, notes: 0 });
    expect(await run(2, lost)).toEqual({ result: 'measured', tries: 3, reloads: 2, notes: 2 });
  });

  test('a real failure is never tried again, and one that goes on fails after three tries', async () => {
    const message = 'Failed to fetch dynamically imported module';
    expect(await run(1, 'WebGL context lost')).toEqual({ result: message, tries: 1, reloads: 0, notes: 0 });
    expect(await run(9, lost)).toEqual({ result: message, tries: 3, reloads: 2, notes: 2 });
  });
});
