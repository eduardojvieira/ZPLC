import { describe, expect, it } from 'bun:test';

import { PART_CAP, pagedSurfaces, partsOf } from './capture';

describe('a page taller than the window is pictured in parts (UXV-003)', () => {
  it('takes one picture per window height, part 1 being the capture itself, up to the cap', () => {
    expect(partsOf(900, 900)).toEqual({ count: 1, needed: 1 });
    expect(partsOf(901, 900)).toEqual({ count: 2, needed: 2 });
    expect(partsOf(2000, 900)).toEqual({ count: 3, needed: 3 });
    expect(partsOf(900 * 20, 900)).toEqual({ count: PART_CAP, needed: 20 });
    expect(PART_CAP).toBe(16);
  });

  it('pictures the whole reading of the sample lesson and its frame; the try-it is a block of the same page', () => {
    expect(pagedSurfaces()).toEqual(['learn.reading', 'learn.readingFrame']);
  });
});
