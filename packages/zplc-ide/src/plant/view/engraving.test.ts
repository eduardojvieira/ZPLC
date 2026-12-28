import { describe, expect, it } from 'bun:test';
import { engrave, engravedTriangles } from './engraving';

const NAME_CHARACTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_'];

describe('PL-20 the letters of an engraved plate', () => {
  it('every character a part name may have is drawn, and no two look the same', () => {
    const drawn = NAME_CHARACTERS.map((c) => JSON.stringify(engrave(c, 1).strokes));
    for (const [i, strokes] of drawn.entries()) expect([NAME_CHARACTERS[i], strokes.length > 2]).toEqual([NAME_CHARACTERS[i], true]);
    expect(new Set(drawn).size).toBe(drawn.length);
  });

  it('a text is centred, its capitals are as tall as asked, and a longer name is wider', () => {
    const { strokes, width, stroke } = engrave('HH', 0.03);
    const xs = strokes.flatMap(([ax, , bx]) => [ax, bx]);
    const ys = strokes.flatMap(([, ay, , by]) => [ay, by]);
    expect(Math.min(...xs)).toBeCloseTo(-Math.max(...xs), 9);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.03, 9);
    expect(Math.max(...xs) - Math.min(...xs) + stroke).toBeCloseTo(width, 9);
    expect(engrave('StartButton', 0.03).width).toBeGreaterThan(engrave('EyeFar', 0.03).width);
  });

  it('every triangle faces the reader and stays inside the width', () => {
    const { width } = engrave('EyeFar_1', 0.03);
    const t = engravedTriangles('EyeFar_1', 0.03);
    for (let i = 0; i < t.length; i += 9) {
      const [ax, ay, , bx, by, , cx, cy] = t.slice(i, i + 9) as unknown as number[];
      expect((bx! - ax!) * (cy! - ay!) - (by! - ay!) * (cx! - ax!)).toBeGreaterThan(0);
      for (const x of [ax!, bx!, cx!]) expect(Math.abs(x)).toBeLessThanOrEqual(width / 2 + 0.003);
    }
  });
});
