import { describe, expect, test } from 'bun:test';
import { chromiumFlags } from '../journeyApp';
import { parkedPointer } from './capture';

describe('the launch of the pictures two runs can compare (UXV-003)', () => {
  test('UXV-003 the stable launch paints no tile over its old content, the default launch does not ask for it', () => {
    expect(chromiumFlags({ stable: true })).toContain('--disable-partial-raster');
    expect(chromiumFlags({ stable: true, gl: 'software' })).toContain('--disable-partial-raster');
    expect(chromiumFlags({})).not.toContain('--disable-partial-raster');
  });

  test('UXV-003 the pointer is parked in the bottom-left corner of the window', () => {
    expect(parkedPointer(900)).toEqual({ type: 'mouseMoved', x: 1, y: 899 });
  });
});
