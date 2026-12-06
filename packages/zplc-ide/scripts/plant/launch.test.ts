import { describe, expect, test } from 'bun:test';

import { electronFlags } from './launch';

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
