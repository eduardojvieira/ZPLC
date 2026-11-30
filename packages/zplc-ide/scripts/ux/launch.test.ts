import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { chromiumFlags } from '../journeyApp';

describe('the launch of the pictures two runs can compare (UXV-003)', () => {
  test('UXV-003 the stable launch paints no tile over its old content, the default launch does not ask for it', () => {
    expect(chromiumFlags({ stable: true })).toContain('--disable-partial-raster');
    expect(chromiumFlags({ stable: true, gl: 'software' })).toContain('--disable-partial-raster');
    expect(chromiumFlags({})).not.toContain('--disable-partial-raster');
  });

  test('UXV-003 the pointer is parked before the first picture, which is the Welcome screen', () => {
    const source = readFileSync(join(import.meta.dir, 'capture.ts'), 'utf8');
    const park = source.indexOf('await parkPointer();');
    expect(park).toBeGreaterThan(0);
    expect(park).toBeLessThan(source.indexOf('await takeIfShowing(welcome)'));
    expect(source.indexOf('const parkPointer')).toBeLessThan(park);
  });
});
