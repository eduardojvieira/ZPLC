/** The workpieces and the nails of a pallet (PL-10, items): a moulded part, a machined part, and boards held by what holds them. */
import { describe, expect, it } from 'bun:test';
import type { BodyPose, Vec3 } from '../contracts';
import { palletBoxes } from './geometry';
import { NAILS, palletNailMatrices, palletNails, workpieceMesh } from './goods';

describe('PL-10 a workpiece looks moulded or machined', () => {
  for (const kind of ['plastic', 'metal'] as const)
    describe(kind, () => {
      const { position, normal, colour, index } = workpieceMesh(kind);
      const at = (from: Float32Array, i: number) => [0, 1, 2].map((k) => from[i * 3 + k]!) as [number, number, number];
      const triangles = Array.from(
        { length: index.length / 3 },
        (_, t) => [0, 1, 2].map((k) => index[t * 3 + k]!) as [number, number, number],
      );

      it('is drawn inside its collision box, and fills it to a hundredth', () => {
        for (const v of position) expect(Math.abs(v)).toBeLessThanOrEqual(0.5);
        for (const axis of [0, 1, 2])
          for (const sign of [1, -1])
            expect(Math.max(...Array.from({ length: position.length / 3 }, (_, i) => sign * at(position, i)[axis]!))).toBeGreaterThan(0.49);
      });

      it('every triangle faces the way of its normal', () => {
        for (const [a, b, c] of triangles) {
          const [p, q, r] = [at(position, a), at(position, b), at(position, c)];
          const [u, v] = [q, r].map((to) => to.map((x, i) => x - p[i]!)) as [number[], number[]];
          const cross = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
          const n = at(normal, a);
          expect(cross[0]! * n[0] + cross[1]! * n[1] + cross[2]! * n[2]).toBeGreaterThan(0);
        }
      });

      it('has broken edges, and on top what tells how it was made', () => {
        const slanted = triangles.filter(([a]) => at(normal, a).filter((v) => Math.abs(v) > 0.3).length > 1);
        expect(slanted.length).toBeGreaterThanOrEqual(24); // two for each of the twelve edges, and the corners
        const up = triangles.filter(([a]) => at(normal, a)[1] > 0.9);
        const heights = new Set(up.flatMap((t) => t.map((i) => Math.round(at(position, i)[1] * 100) / 100)));
        const shades = new Set(up.map(([a]) => Math.round(colour[a * 3]! * 10) / 10));
        if (kind === 'plastic')
          expect(Math.min(...heights)).toBeLessThan(0.46); // a pocket, as thin walls ask for
        else expect(Math.min(...shades)).toBeLessThan(0.5); // a bore and the holes round it
      });

      it('keeps its colour: its shades are about 1 on the whole', () => {
        const mean = Array.from({ length: colour.length / 3 }, (_, i) => colour[i * 3]!).reduce((s, v) => s + v, 0) / (colour.length / 3);
        expect(mean).toBeGreaterThan(0.7);
        expect(mean).toBeLessThan(1.3);
      });
    });
});

describe('PL-10 a pallet with its nails', () => {
  const size: Vec3 = [1.2, 0.15, 0.8];
  it('has two in each deck board over each runner, flush with the wood', () => {
    const boards = palletBoxes(size).slice(0, 5);
    const runners = palletBoxes(size).slice(5);
    const nails = palletNails(size);
    expect(nails).toHaveLength(NAILS);
    const over = (at: Vec3, box: { centre: Vec3; size: Vec3 }) =>
      [0, 2].every((i) => Math.abs(at[i]! - box.centre[i]!) < box.size[i]! / 2 - 0.004);
    for (const board of boards)
      for (const runner of runners) expect(nails.filter((n) => over(n, board) && over(n, runner))).toHaveLength(2);
    for (const n of nails) expect(size[1] / 2 - n[1]).toBeLessThan(0.002);
  });

  it('they go with the pallet, turned as it lies', () => {
    const pallet = {
      id: 'p',
      part: 'pallet',
      kind: 'pallet',
      size,
      p: [1, 0.5, 2],
      q: [0, Math.SQRT1_2, 0, Math.SQRT1_2],
    } as unknown as BodyPose;
    const m = palletNailMatrices([pallet]);
    expect(m).toHaveLength(NAILS * 16);
    const [x, , z] = palletNails(size)[0]!;
    expect([m[12]!, m[14]!]).toEqual([expect.closeTo(1 + z, 5), expect.closeTo(2 - x, 5)]);
    expect(m[13]!).toBeCloseTo(0.5 + size[1] / 2 - 0.0005, 3);
  });
});
