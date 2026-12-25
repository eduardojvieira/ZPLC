import { describe, expect, it } from 'bun:test';
import { paletteFor } from './displayModes';
import { HALL, hallCeiling, hallSide, hallSize, reflectedRoom, SIDES } from './hall';

describe('PL-04 the hall round the cell', () => {
  it('leaves free floor round a scene of any size, and the first view stands inside it', () => {
    for (const reach of [1.5, 4, 9, 20])
      for (const eye of [3, 8, 16, 30]) {
        const half = hallSize(reach, eye);
        expect(half - HALL.racks).toBeGreaterThan(eye);
        for (const side of SIDES)
          for (const { size, at } of hallSide(half, side)) {
            const near = side === 'back' || side === 'front' ? Math.abs(at[2]) - size[2] / 2 : Math.abs(at[0]) - size[0] / 2;
            expect(near).toBeGreaterThanOrEqual(reach + HALL.clear - 1e-9);
          }
      }
  });

  it('stands on the floor, holds together and is the same every time', () => {
    for (const side of SIDES) {
      const boxes = hallSide(12, side);
      expect(boxes).toEqual(hallSide(12, side));
      expect(Math.min(...boxes.map((b) => b.at[1] - b.size[1] / 2))).toBeGreaterThanOrEqual(-1e-9);
      // everything over the floor rests on, or is against, another box
      for (const box of boxes) {
        if (box.at[1] - box.size[1] / 2 < 0.05) continue;
        const touches = boxes.some(
          (other) =>
            other !== box && [0, 1, 2].every((i) => Math.abs(box.at[i]! - other.at[i]!) <= (box.size[i]! + other.size[i]!) / 2 + 0.03),
        );
        expect(touches).toBe(true);
      }
    }
  });

  it('its cartons and pallets are much greyer than the box that a cell moves, so none is taken for it', () => {
    const chroma = (hex: number) => {
      const c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
      return Math.max(...c) - Math.min(...c);
    };
    const moved = chroma(paletteFor({ mode: 'light', reducedMotion: false }).carton);
    // What stands on a shelf or on the floor of a rack: wider and deeper than a post, and not as wide as a wall.
    const goods = SIDES.flatMap((side) => hallSide(12, side)).filter(({ size }) => size.every((v) => v > 0.1 && v < 1.2));
    expect(goods.length).toBeGreaterThan(50);
    for (const { colour } of goods) expect(chroma(colour)).toBeLessThan(0.4 * moved);
  });

  it('costs few triangles: a quiet backdrop, not a second scene', () => {
    const boxes = SIDES.flatMap((side) => hallSide(hallSize(9, 16), side)).length + hallCeiling(hallSize(9, 16)).length;
    expect(boxes * 12).toBeLessThan(20_000);
  });
});

describe('PL-02 the room that the machines reflect', () => {
  it('has rows of lamps far brighter than white, a bright door, and dark columns between paler walls', () => {
    const lights = reflectedRoom().map((box) => box.light ?? 0);
    expect(lights.filter((l) => l > 10).length).toBeGreaterThanOrEqual(12);
    expect(lights.filter((l) => l > 4 && l < 10).length).toBeGreaterThanOrEqual(1);
    expect(lights.filter((l) => l < 0.5).length).toBeGreaterThanOrEqual(8);
  });
});
