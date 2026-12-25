import { describe, expect, it } from 'bun:test';
import type { Vec3 } from '../contracts';
import { FOV_DEG, type Bounds } from './camera';
import {
  contactShade,
  floorFinish,
  groundBoxes,
  OVER_FLOOR,
  printsOf,
  SHADE_SHEET_M,
  walkwayLine,
  type Footprint,
  type Pixels,
} from './floor';
import { piece } from './models/shared';
import { STANDING_M } from './opening';

const scene: Bounds = { min: [-1.2, 0, -0.8], max: [1.2, 1, 0.5] };
const at = ({ data, width }: Pixels, x: number, y: number, channel = 0) => data[(y * width + x) * 4 + channel]!;

describe('PL-03 the finish of the floor', () => {
  const { colour, roughness } = floorFinish();

  it('is calm: a point differs little from the next, and the whole from its mean', () => {
    const slab = [];
    let steps = 0;
    for (let y = 4; y < 250; y++)
      for (let x = 4; x < 250; x++) {
        slab.push(at(colour, x, y));
        steps = Math.max(steps, Math.abs(at(colour, x, y) - at(colour, x + 1, y)));
      }
    expect(steps).toBeLessThanOrEqual(3);
    expect(Math.max(...slab) - Math.min(...slab)).toBeGreaterThan(6); // but it has clouds
    expect(Math.max(...slab) - Math.min(...slab)).toBeLessThan(40);
  });

  it('tiles: the last pixel of a slab meets the first of the next across a joint, and the joints are darker', () => {
    const { width } = colour;
    for (let y = 6; y < 250; y += 9) {
      expect(Math.abs(at(colour, width - 1, y) - at(colour, 2, y))).toBeLessThanOrEqual(8);
      expect(at(colour, 0, y)).toBeLessThan(at(colour, 6, y) - 25);
      expect(at(colour, width / 2, y)).toBeLessThan(at(colour, width / 2 + 6, y) - 25);
    }
  });

  it('is satin everywhere: never a mirror and never chalk', () => {
    for (let i = 1; i < roughness.data.length; i += 4) {
      expect(roughness.data[i]!).toBeGreaterThan(130);
      expect(roughness.data[i]!).toBeLessThanOrEqual(255);
    }
  });
});

describe('PL-03 the walkway line', () => {
  it('goes round the scene without touching it, and its four strips meet and do not lie on each other', () => {
    const strips = walkwayLine(scene);
    const box = ({ size, at: c }: (typeof strips)[number]) => [
      c[0] - size[0] / 2,
      c[0] + size[0] / 2,
      c[2] - size[2] / 2,
      c[2] + size[2] / 2,
    ];
    for (const strip of strips) {
      const [x0, x1, z0, z1] = box(strip) as [number, number, number, number];
      expect(x1 < scene.min[0] - 0.5 || x0 > scene.max[0] + 0.5 || z1 < scene.min[2] - 0.5 || z0 > scene.max[2] + 0.5).toBe(true);
    }
    const area = strips.reduce((sum, { size }) => sum + size[0] * size[2], 0);
    const [w, d] = [2.4 + 2.6, 1.3 + 2.6];
    expect(area).toBeCloseTo((w + 0.075) * (d + 0.075) - (w - 0.075) * (d - 0.075), 9);
  });
});

describe('PL-02 the sheet that darkens the floor, in the depth buffer', () => {
  // A buffer of 24 bits, the near and far planes of the renderer, and a picture of 720 pixels high.
  const [near, far, pixel, smallest] = [0.1, 1000, (2 * Math.tan((FOV_DEG * Math.PI) / 360)) / 720, 2 ** -24];
  const depth = (z: number) => (far * (z - near)) / (z * (far - near));

  it('is over the floor and the painted line, and under a foot plate 10 mm thick, from any distance', () => {
    for (const eye of [0.5, STANDING_M, 4])
      for (const away of [2, 5, 10, 20, 30]) {
        const down = Math.atan2(eye, away);
        // Where the ray of the middle of the picture, and the one of the next pixel, meet a level surface.
        const at = (height: number, off = 0) => depth(((eye - height) / Math.sin(down + off)) * Math.cos(off));
        const slope = Math.abs(at(SHADE_SHEET_M, pixel) - at(SHADE_SHEET_M));
        const { polygonOffsetFactor: factor, polygonOffsetUnits: units } = OVER_FLOOR;
        const sheet = at(SHADE_SHEET_M) + slope * factor + units * smallest;
        expect([eye, away, sheet < at(0) - 2 * smallest, sheet > at(0.01) + 2 * smallest]).toEqual([eye, away, true, true]);
      }
  });
});

describe('PL-02 the darkening where a machine meets the floor', () => {
  const square = (x: number, z: number, half: number, bottom: number): Footprint => ({
    corners: [
      [x - half, z - half],
      [x + half, z - half],
      [x + half, z + half],
      [x - half, z + half],
    ],
    bottom,
  });
  const alphaAt = (prints: Footprint[], x: number, z: number) => {
    const shade = contactShade(prints, scene);
    const px = Math.round(((x - shade.centre[0]) / shade.size[0] + 0.5) * shade.width - 0.5);
    const py = Math.round(((z - shade.centre[1]) / shade.size[1] + 0.5) * shade.height - 0.5);
    return at(shade, px, py, 3);
  };

  it('is dark under a foot, fades within a hand of it, and there is none out on the floor or without machines', () => {
    const foot = [square(0.5, 0.2, 0.06, 0)];
    expect(alphaAt(foot, 0.5, 0.2)).toBeGreaterThan(110);
    expect(alphaAt(foot, 0.6, 0.2)).toBeLessThan(alphaAt(foot, 0.5, 0.2) / 2);
    expect(alphaAt(foot, 0.9, 0.2)).toBe(0);
    expect(alphaAt([], 0.5, 0.2)).toBe(0);
  });

  it('is softer the higher the thing is over the floor, and nothing high up darkens it', () => {
    const [low, high, far] = [0.1, 0.8, 3].map((bottom) => alphaAt([square(0, 0, 0.4, bottom)], 0, 0));
    expect(low!).toBeGreaterThan(high!);
    expect(high!).toBeGreaterThan(20);
    expect(far!).toBe(0);
    expect(alphaAt([square(0, 0, 0.4, 0.8)], 0.55, 0)).toBeGreaterThan(alphaAt([square(0, 0, 0.4, 0)], 0.55, 0));
  });

  it('is under a cable only where the cable is low, not under the box round all of it', () => {
    const path: Vec3[] = [
      [-0.5, 2, 0],
      [0.5, 2, 0],
      [0.5, 0.01, 0],
      [0.6, 0.01, 0.1],
    ];
    const low = groundBoxes(piece('supply', { kind: 'tube', points: path, radius: 0.006 }, [0, 0, 0], 'cable')).filter(
      ({ at: [, y], half }) => y - half[1] < 1.2,
    );
    expect(low.length).toBe(2);
    for (const {
      at: [x],
      half,
    } of low)
      expect(x - half[0]).toBeGreaterThan(0.48);
    // Every stretch that is low darkens the floor, and none of what hangs high does.
    const run: Vec3[] = [
      [-0.5, 2, 0.3],
      [-0.5, 0.01, 0.3],
      [0, 0.01, 0.3],
      [0, 0.01, 0],
      [0.5, 0.01, 0],
    ];
    const cable = piece('supply', { kind: 'tube', points: run, radius: 0.006 }, [0, 0, 0], 'cable');
    const prints = printsOf(cable, (at) => at);
    expect(prints.length).toBe(4);
    for (const [x, z] of [
      [-0.5, 0.3],
      [-0.25, 0.3],
      [0, 0.15],
      [0.25, 0],
      [0.5, 0],
    ] as const)
      expect([x, z, alphaAt(prints, x, z) > 10]).toEqual([x, z, true]);
    expect(alphaAt(prints, -0.25, 0)).toBe(0);
    // Any other piece is its own box.
    expect(groundBoxes(piece('foot', { kind: 'box', size: [0.2, 0.02, 0.1], bevel: 0 }, [0, 0, 0], 'steel'))).toEqual([
      { at: [0, 0, 0], half: [0.1, 0.01, 0.05] },
    ]);
  });

  it('shows a leg thinner than a cell of the map, and a turned plate where it lies', () => {
    expect(alphaAt([square(0.31, -0.2, 0.002, 0)], 0.31, -0.2)).toBeGreaterThan(5);
    const turned: Footprint = {
      corners: [
        [0.4, 0],
        [0, 0.4],
        [-0.4, 0],
        [0, -0.4],
      ],
      bottom: 0,
    };
    expect(alphaAt([turned], 0, 0)).toBeGreaterThan(120);
    expect(alphaAt([turned], 0.33, 0.33)).toBe(0);
  });
});
