import { describe, expect, it } from 'bun:test';
import { cartonMesh } from './carton';

describe('PL-10 the carton', () => {
  const { position, normal, colour, index } = cartonMesh();
  const triangles = Array.from({ length: index.length / 3 }, (_, t) => [0, 1, 2].map((k) => index[t * 3 + k]!));
  const at = (from: Float32Array, i: number) => [0, 1, 2].map((k) => from[i * 3 + k]!) as [number, number, number];

  it('is drawn inside its collision box, and fills it to a hundredth', () => {
    for (const v of position) expect(Math.abs(v)).toBeLessThanOrEqual(0.5);
    expect(Math.max(...position)).toBeGreaterThan(0.49);
  });

  it('every triangle faces out', () => {
    for (const [a, b, c] of triangles) {
      const [p, q, r] = [a!, b!, c!].map((i) => at(position, i)) as unknown as [number[], number[], number[]];
      const [u, v] = [0, 1].map((k) => [q, r][k]!.map((x, i) => x - p[i]!)) as [number[], number[]];
      const cross = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const n = at(normal, a!);
      expect(cross[0]! * n[0] + cross[1]! * n[1] + cross[2]! * n[2]).toBeGreaterThan(0);
    }
  });

  it('has a paler tape over the dark seam of its flaps, and dark marks on both long sides that stand the right way up', () => {
    const faces = (axis: number, sign: number) => triangles.filter(([a]) => at(normal, a!)[axis]! * sign > 0.9);
    const shades = (list: number[][]) => new Set(list.map(([a]) => Number(colour[a! * 3]!.toFixed(2))));
    expect([...shades(faces(1, 1))].some((s) => s > 1.2)).toBe(true);
    expect([...shades(faces(1, 1))].some((s) => s < 0.5)).toBe(true);
    for (const sign of [1, -1]) {
      const ink = faces(2, sign).filter(([a]) => colour[a! * 3]! < 0.4);
      expect(ink.length).toBeGreaterThan(12);
      const heights = ink.flatMap((t) => t.map((i) => at(position, i)[1]));
      expect(Math.max(...heights)).toBeLessThan(0); // in the lower half of the side
    }
  });
});
