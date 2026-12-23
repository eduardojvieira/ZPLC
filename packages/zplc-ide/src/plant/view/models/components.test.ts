/** What moves a machine and what feeds it (PL-10): the gear motor, the pneumatic cylinder, the air hose and the cable with its connector. */
import { describe, expect, it } from 'bun:test';
import * as THREE from 'three';
import type { Vec3 } from '../../contracts';
import { paletteFor } from '../displayModes';
import { roleLook } from '../look';
import { pieceGeometry } from '../renderer';
import { slot } from './models.fixtures';
import { AIM, airHose, gearMotor, pieceExtent, placed, pluggedCable, pneumaticCylinder, rotate, type Aim, type Piece } from './shared';

const AIMS = Object.keys(AIM) as Aim[];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const far = (a: Vec3, b: Vec3) => Math.hypot(...minus(a, b));
/** How far a piece reaches along a direction square to the axes of the part. */
const reach = (p: Piece, way: Vec3) => dot(p.at, way) + dot(pieceExtent(p), way.map(Math.abs) as unknown as Vec3);
const cylinder = (extended: number, aim: Aim = '+z') => pneumaticCylinder('push', [0.2, 0.5, -0.1], { aim, stroke: 0.3, extended });
const every = [
  ...gearMotor('m', [0, 0, 0]).pieces,
  ...cylinder(0.4).pieces,
  airHose('h', [
    [0, 0, 0],
    [0, 0.1, 0.1],
    [0, 0, 0.3],
  ]),
  ...pluggedCable('c', [0, 0, 0], '-x', [[-0.1, -0.1, 0]]),
];

describe('PL-10 what moves a machine and what feeds it', () => {
  it('every piece has a slot of its own, a size, and a look in every display mode, and three can draw it', () => {
    expect(new Set(every.map((p) => p.slot)).size).toBe(every.length);
    for (const p of every) {
      expect(Math.min(...pieceExtent(p))).toBeGreaterThan(0);
      for (const mode of ['light', 'dark', 'high-contrast'] as const)
        expect(roleLook(p.role, 'any', paletteFor({ mode, reducedMotion: false }))).toBeDefined();
      const g = pieceGeometry(THREE, {}, p.shape);
      g.computeBoundingBox();
      const half = pieceExtent({ ...p, yaw: 0, q: undefined });
      for (const [i, k] of (['x', 'y', 'z'] as const).entries()) {
        expect(g.boundingBox!.max[k]).toBeLessThanOrEqual(half[i]! + 0.012); // a hose swings a little past its points
        expect(g.boundingBox!.min[k]).toBeGreaterThanOrEqual(-half[i]! - 0.012);
      }
    }
  });

  it('is aimed along any axis: the shaft and the rod come out that way, and the parts of it keep their places', () => {
    for (const aim of AIMS) {
      const way = rotate(AIM[aim], [0, 0, 1]);
      const motor = gearMotor('m', [1, 2, 3], { aim, shaft: 0.05 });
      expect(dot(minus(slot(motor.pieces, 'm-shaft').at, [1, 2, 3]), way)).toBeGreaterThan(0.05);
      expect(dot(minus(slot(motor.pieces, 'm-fan').at, [1, 2, 3]), way)).toBeLessThan(-0.2);
      const straight = gearMotor('m', [0, 0, 0], { shaft: 0.05 }).pieces;
      motor.pieces.forEach((p, i) => expect(far(p.at, [1, 2, 3])).toBeCloseTo(far(straight[i]!.at, [0, 0, 0]), 9));
      const push = cylinder(1, aim);
      expect(dot(minus(push.tip, [0.2, 0.5, -0.1]), way)).toBeCloseTo(0.33, 9);
    }
  });

  it('PL-23 the fan of a motor turns with its shaft, and nothing else of it moves', () => {
    const [still, turned] = [gearMotor('m', [0, 0, 0]).pieces, gearMotor('m', [0, 0, 0], { turned: 1 }).pieces];
    expect(still.filter((p, i) => JSON.stringify(p) !== JSON.stringify(turned[i])).map((p) => p.slot)).toEqual(['m-fan']);
  });

  it('PL-11 a motor holds together: each piece touches another, and its cable starts at its gland', () => {
    const { pieces, gland } = gearMotor('m', [0, 0, 0]);
    for (const p of pieces) {
      const e = pieceExtent(p);
      const touches = pieces.some(
        (o) => o !== p && [0, 1, 2].every((i) => Math.abs(p.at[i]! - o.at[i]!) <= e[i]! + pieceExtent(o)[i]! + 0.0015),
      );
      expect([p.slot, touches]).toEqual([p.slot, true]);
    }
    const socket = slot(pieces, 'm-gland');
    expect(gland[1]).toBeCloseTo(socket.at[1] - pieceExtent(socket)[1], 2);
  });

  it('PL-11 the rod of a cylinder comes out by its stroke, always from inside the barrel, and its shape never changes', () => {
    const z: Vec3 = [0, 0, 1];
    const front = -0.1;
    const barrelOf = (pieces: readonly Piece[]) => slot(pieces, 'push-barrel');
    let shape: unknown;
    for (const f of [0, 0.25, 0.5, 1]) {
      const { pieces, tip, length } = cylinder(f);
      const rod = slot(pieces, 'push-rod');
      expect(reach(rod, z)).toBeCloseTo(front + 0.03 + f * 0.3, 9);
      expect(tip[2]).toBeCloseTo(reach(rod, z), 9);
      const end = rod.at[2] - pieceExtent(rod)[2];
      expect(end).toBeLessThan(front - 0.02); // still in the front cap
      expect(end).toBeGreaterThan(front - length); // and not out of the back
      shape ??= rod.shape;
      expect(rod.shape).toEqual(shape as Piece['shape']);
      expect(barrelOf(pieces)).toEqual(barrelOf(cylinder(0).pieces));
    }
  });

  it('PL-23 the switch at each end of a cylinder lights when the rod is there, and neither does on the way', () => {
    const lit = (f: number) =>
      cylinder(f)
        .pieces.filter((p) => p.role === 'lamp')
        .map((p) => p.slot);
    expect([lit(0), lit(0.5), lit(1)]).toEqual([['push-lamp-rear'], [], ['push-lamp-front']]);
  });

  it('the mouths of its fittings are on the side asked for, where a hose starts', () => {
    for (const [ports, i, sign] of [
      ['top', 1, 1],
      ['bottom', 1, -1],
      ['right', 0, 1],
      ['left', 0, -1],
    ] as const) {
      const { air, pieces } = pneumaticCylinder('p', [0, 0, 0], { stroke: 0.2, extended: 0, ports });
      for (const end of ['rear', 'front'] as const) {
        expect(air[end][i]! * sign).toBeGreaterThan(0.05);
        expect(reach(slot(pieces, `p-ring-${end}`), [0, 1, 2].map((k) => (k === i ? sign : 0)) as unknown as Vec3)).toBeCloseTo(
          air[end][i]! * sign,
          9,
        );
      }
      expect(far(air.rear, air.front)).toBeGreaterThan(0.2);
    }
  });

  it('a plug stands out of its device and the cable leaves it in line before it bends', () => {
    const [nut, plug, wire] = pluggedCable('c', [0, 0.1, 0], '-x', [[-0.2, 0, 0.1]]);
    expect(reach(nut!, [1, 0, 0])).toBeCloseTo(0, 9);
    expect(reach(plug!, [1, 0, 0])).toBeCloseTo(nut!.at[0] - pieceExtent(nut!)[0], 9);
    const points = (wire!.shape as { points: readonly Vec3[] }).points.map((p) => p.map((v, i) => v + wire!.at[i]!));
    expect(points[0]![1]).toBeCloseTo(0.1, 9);
    expect(points[1]![1]).toBeCloseTo(0.1, 9);
    expect(points.at(-1)!.map((v) => Number(v.toFixed(9)))).toEqual([-0.2, 0, 0.1]);
  });

  it('placing a component turns the pieces that were already turned', () => {
    const [p] = placed([{ ...slot(gearMotor('m', [0, 0, 0], { turned: Math.PI / 2 }).pieces, 'm-fan') }], [0, 0, 0], AIM['+x']);
    const tip = rotate(p!.q!, [1, 0, 0]);
    expect(tip.map((v) => Number(v.toFixed(6)) + 0)).toEqual([0, -1, 0]);
  });
});
