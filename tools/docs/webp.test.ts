// The plant in motion of the landing page (PUB-003) is an animated WebP made from still WebP frames that Chromium writes.
import { describe, expect, it } from 'bun:test';

import { imageSize } from './capture-screenshots';
import { animateWebp } from './webp';

/** A still lossy WebP: RIFF, WEBP, then one `VP8 ` chunk whose frame header holds the width and the height. */
function still(width: number, height: number, fill: number): Uint8Array {
  const data = Buffer.from([0x10, 0x02, 0x00, 0x9d, 0x01, 0x2a, width & 0xff, width >> 8, height & 0xff, height >> 8, fill, fill]);
  const chunk = Buffer.concat([Buffer.from('VP8 ', 'latin1'), Buffer.alloc(4), data]);
  chunk.writeUInt32LE(data.length, 4);
  const riff = Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBP', 'latin1'), chunk]);
  riff.writeUInt32LE(riff.length - 8, 4);
  return new Uint8Array(riff);
}

/** The chunks of a RIFF WebP, as four-character code and payload. */
function chunks(bytes: Buffer): { code: string; data: Buffer }[] {
  const found: { code: string; data: Buffer }[] = [];
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = bytes.readUInt32LE(at + 4);
    found.push({ code: bytes.toString('latin1', at, at + 4), data: bytes.subarray(at + 8, at + 8 + size) });
    at += 8 + size + (size % 2);
  }
  return found;
}

describe('animateWebp', () => {
  it('makes one looping animation of the frames, each shown for the given time, on the canvas of the first', () => {
    const out = Buffer.from(animateWebp([still(1400, 624, 1), still(1400, 624, 2)], 100));
    expect(out.toString('latin1', 0, 4)).toBe('RIFF');
    expect(out.readUInt32LE(4)).toBe(out.length - 8);
    expect(out.toString('latin1', 8, 12)).toBe('WEBP');
    const found = chunks(out);
    expect(found.map(({ code }) => code)).toEqual(['VP8X', 'ANIM', 'ANMF', 'ANMF']);
    expect(found[0]!.data[0]! & 0x02).toBe(0x02);
    expect(imageSize(new Uint8Array(out))).toEqual({ width: 1400, height: 624 });
    expect(found[1]!.data.readUInt16LE(4)).toBe(0);
    for (const [index, frame] of found.slice(2).entries()) {
      // x, y (24 bits each, halved), width and height minus one, then the duration (24 bits)
      expect(frame.data.readUIntLE(6, 3)).toBe(1399);
      expect(frame.data.readUIntLE(9, 3)).toBe(623);
      expect(frame.data.readUIntLE(12, 3)).toBe(100);
      const inner = chunks(Buffer.concat([Buffer.alloc(12), frame.data.subarray(16)]));
      expect(inner.map(({ code }) => code)).toEqual(['VP8 ']);
      expect(inner[0]!.data.at(-1)).toBe(index + 1);
    }
  });

  it('refuses frames of different sizes and an empty list', () => {
    expect(() => animateWebp([still(10, 10, 1), still(12, 10, 1)], 100)).toThrow('every frame must be 10x10');
    expect(() => animateWebp([], 100)).toThrow('no frame');
  });
});
