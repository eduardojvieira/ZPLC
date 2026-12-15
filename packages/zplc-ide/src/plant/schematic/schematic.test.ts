import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'bun:test';
import type { PartDefinition, PlantSceneFile } from '../contracts';
import { catalogue as shipped, createCatalogue } from '../core/catalogue';
import '../core/plantCore'; // registers the shipped parts in `shipped`
import { parseScene } from '../core/scene';
import { LABEL_FONT_PX, labelWidth, schematicFor } from './schematic';

const def = (id: string, snap: [number, number, number][] = []): PartDefinition => ({
  id,
  family: 'conveyors',
  names: { en: id, es: id },
  config: {},
  signals: () => [],
  actions: [],
  snapPoints: () => snap.map((position, i) => ({ name: `s${i}`, position, normalYDeg: 0, accepts: [] })),
  doc: { en: '', es: '' },
});
const defs = [
  def('belt', [
    [-1, 0, 0],
    [1, 0, 0],
  ]),
  def('sensor'),
  def('button'),
];
const cat = createCatalogue(defs);
const scene = (parts: PlantSceneFile['parts']): PlantSceneFile => ({ schemaVersion: 1, name: 'x', parts, cameras: [] });
const part = (id: string, kind: string, x: number, z: number) => ({
  id,
  part: kind,
  name: id.toUpperCase(),
  position: [x, 0, z] as const,
  rotationYDeg: 0,
  config: {},
});

describe('schematic', () => {
  it('VIS-007 every catalogue part draws in the schematic and no scene has a hand-made drawing', () => {
    const s = schematicFor(scene(defs.map((d, i) => part(d.id, d.id, i, 0))), cat);
    expect(s.shapes.map((sh) => sh.part)).toEqual(['belt', 'sensor', 'button']);
    expect(s.labels.map((l) => l.text)).toEqual(['BELT', 'SENSOR', 'BUTTON']);
    for (const sh of s.shapes) expect(sh.w).toBeGreaterThan(0);
    const parts = defs.map((d, i) => part(d.id, d.id, i, 0));
    expect(schematicFor({ ...scene(parts), name: 'another scene' }, cat)).toEqual(s);
  });

  it('VIS-007 the schematic of the same scene is byte-identical on repeated generation', () => {
    const sc = scene([part('b1', 'belt', 0, 0), part('s1', 'sensor', 1, 1)]);
    expect(JSON.stringify(schematicFor(sc, cat))).toBe(JSON.stringify(schematicFor(sc, cat)));
  });

  it('VIS-007 shapes lie inside the canvas and a longer part draws wider', () => {
    const s = schematicFor(scene([part('b1', 'belt', 0, 0), part('s1', 'sensor', 3, -2)]), cat);
    for (const sh of s.shapes) {
      expect(sh.x).toBeGreaterThanOrEqual(0);
      expect(sh.y).toBeGreaterThanOrEqual(0);
      expect(sh.x + sh.w).toBeLessThanOrEqual(s.width);
      expect(sh.y + sh.h).toBeLessThanOrEqual(s.height);
    }
    expect(s.shapes[0]!.w).toBeGreaterThan(s.shapes[1]!.w);
  });

  it('VIS-007 a part missing from the catalogue still draws as a marker', () => {
    const s = schematicFor(scene([part('z', 'unknown', 0, 0)]), cat);
    expect(s.shapes).toHaveLength(1);
  });
});

const PACKAGE = join(import.meta.dir, '..', '..', '..');
/** Every scene the product ships: the scene library and the scenes of the projects and lessons. */
const SHIPPED_SCENES = [
  ...new Bun.Glob('plant-scenes/*/scene.json').scanSync(PACKAGE),
  ...new Bun.Glob('projects/**/{scene.json,*.scene.json}').scanSync(PACKAGE),
].sort();

describe('schematic labels (UXV F-088)', () => {
  it('F-088 no two part labels overlap in any shipped scene', () => {
    expect(SHIPPED_SCENES.length).toBeGreaterThan(20);
    const overlaps: string[] = [];
    for (const file of SHIPPED_SCENES) {
      const parsed = parseScene(readFileSync(join(PACKAGE, file), 'utf8'));
      if ('problems' in parsed) continue;
      const { labels } = schematicFor(parsed.scene, shipped);
      const box = (l: (typeof labels)[number]) => ({
        left: l.x - labelWidth(l.text) / 2,
        right: l.x + labelWidth(l.text) / 2,
        top: l.y - LABEL_FONT_PX,
        bottom: l.y,
      });
      for (let i = 0; i < labels.length; i++)
        for (let j = i + 1; j < labels.length; j++) {
          const [a, b] = [box(labels[i]!), box(labels[j]!)];
          if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
            overlaps.push(`${relative(PACKAGE, join(PACKAGE, file))}: ${labels[i]!.text} / ${labels[j]!.text}`);
        }
    }
    expect(overlaps).toEqual([]);
  });

  it('F-088 a label lies inside the drawing', () => {
    const s = schematicFor(scene([part('b1', 'belt', 0, 0), part('s1', 'sensor', 0.1, 0)]), cat);
    for (const l of s.labels) {
      expect(l.x - labelWidth(l.text) / 2).toBeGreaterThanOrEqual(0);
      expect(l.x + labelWidth(l.text) / 2).toBeLessThanOrEqual(s.width);
      expect(l.y - LABEL_FONT_PX).toBeGreaterThanOrEqual(0);
      expect(l.y).toBeLessThanOrEqual(s.height);
    }
  });
});

describe('schematic leader lines (UXV F-088)', () => {
  it('F-088 a name away from its part has a leader line that ends on its own part and crosses no other name', () => {
    const problems: string[] = [];
    let displaced = 0;
    for (const file of SHIPPED_SCENES) {
      const parsed = parseScene(readFileSync(join(PACKAGE, file), 'utf8'));
      if ('problems' in parsed) continue;
      const { labels, shapes } = schematicFor(parsed.scene, shipped);
      const box = (l: (typeof labels)[number]) => ({
        left: l.x - labelWidth(l.text) / 2,
        right: l.x + labelWidth(l.text) / 2,
        top: l.y - LABEL_FONT_PX,
        bottom: l.y,
      });
      for (const [i, l] of labels.entries()) {
        const own = shapes[i]!;
        const b = box(l);
        // the gap between the name and its part: an adjacent name is LABEL_GAP (4) away, a displaced one a line or more
        const gap = Math.max(own.x - b.right, b.left - (own.x + own.w), own.y - b.bottom, b.top - (own.y + own.h));
        const where = `${file}: ${l.text}`;
        if (gap <= 8) continue;
        displaced++;
        const leader = l.leader;
        if (!leader) {
          problems.push(`${where} is ${Math.round(gap)} px from its part with no leader line`);
          continue;
        }
        const onEdge =
          (Math.abs(leader.y2 - own.y) < 0.6 || Math.abs(leader.y2 - (own.y + own.h)) < 0.6) &&
          leader.x2 >= own.x - 0.6 &&
          leader.x2 <= own.x + own.w + 0.6;
        if (!onEdge) problems.push(`${where}: the leader line does not end on the edge of its part`);
        const steps = Math.ceil(Math.hypot(leader.x2 - leader.x1, leader.y2 - leader.y1));
        for (const [j, other] of labels.entries()) {
          if (j === i) continue;
          const o = box(other);
          for (let s = 0; s <= steps; s++) {
            const x = leader.x1 + ((leader.x2 - leader.x1) * s) / steps;
            const y = leader.y1 + ((leader.y2 - leader.y1) * s) / steps;
            if (x > o.left && x < o.right && y > o.top && y < o.bottom) {
              problems.push(`${where}: the leader line crosses ${other.text}`);
              break;
            }
          }
        }
      }
    }
    expect(displaced).toBeGreaterThan(0);
    expect(problems).toEqual([]);
  });
});
