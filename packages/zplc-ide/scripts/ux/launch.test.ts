import { describe, expect, test } from 'bun:test';
import { chromiumFlags } from '../journeyApp';
import { parkedPointer } from './capture';

describe('the launch of the pictures two runs can compare (UXV-003)', () => {
  test('UXV-003 the stable launch paints no tile over its old content, the default launch does not ask for it', () => {
    expect(chromiumFlags({ stable: true })).toContain('--disable-partial-raster');
    expect(chromiumFlags({ stable: true, gl: 'software' })).toContain('--disable-partial-raster');
    expect(chromiumFlags({})).not.toContain('--disable-partial-raster');
  });

  test('UXV-003 the default launch has no WebGL on any system, the software one has SwiftShader and neither switch', () => {
    const software = ['--use-angle=swiftshader-webgl', '--use-gl=angle', '--enable-unsafe-swiftshader'];
    const raster = ['--disable-gpu-compositing', '--disable-gpu-rasterization'];
    const stable = ['--num-raster-threads=1', '--disable-partial-raster', '--disable-lcd-text', '--force-color-profile=srgb'];
    expect(chromiumFlags({})).toEqual(['--disable-gpu', '--disable-software-rasterizer']);
    expect(chromiumFlags({ stable: true })).toEqual(['--disable-gpu', '--disable-software-rasterizer', ...stable]);
    expect(chromiumFlags({ gl: 'software' })).toEqual([...software, ...raster]);
    expect(chromiumFlags({ gl: 'software', stable: true })).toEqual([...software, ...raster, ...stable]);
  });

  test('UXV-003 the pointer is parked in the bottom-left corner of the window', () => {
    expect(parkedPointer(900)).toEqual({ type: 'mouseMoved', x: 1, y: 899 });
  });
});
