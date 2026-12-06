import { describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

import { manifestText, type CaptureRecord } from './manifest';
import { pairRuns } from './pair';

/** A PNG of one grey level (8 bits RGBA, filter 0). */
function png(width: number, height: number, level: number): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set([level, level, level, 255], y * (width * 4 + 1) + 1 + x * 4);
  const chunk = (type: string, body: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'ascii');
    return Buffer.concat([head, body, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const record = (name: string): CaptureRecord => ({
  name,
  surface: name.split('--')[0]!,
  state: 'open',
  condition: '1440x900-light-en',
  file: `${name}.png`,
  measures: { elements: 0, controls: 0, texts: 0, focusChecked: 0, focusUnchecked: 0, scene: 'none' },
  defects: [],
  canvases: [],
  unchecked: [],
});

function run(folder: string, pictures: Record<string, number>, parts: Record<string, number[]> = {}) {
  mkdirSync(folder, { recursive: true });
  for (const [name, level] of Object.entries(pictures)) writeFileSync(join(folder, `${name}.png`), png(4, 4, level));
  for (const [name, levels] of Object.entries(parts))
    levels.forEach((level, at) => writeFileSync(join(folder, `${name}--part-${at + 2}.png`), png(4, 4, level)));
  const counts = Object.fromEntries(Object.entries(parts).map(([name, levels]) => [name, levels.length + 1]));
  writeFileSync(join(folder, 'manifest.json'), manifestText(Object.keys(pictures).map(record), [], [], [], {}, { parts: counts }));
}

describe('the same capture before and after a correction (UXV-008)', () => {
  test('UXV-008 one sheet sets each picture of both runs beside its pair with its verdict, changed first, and lists the rest', () => {
    const root = join(mkdtempSync(join(tmpdir(), 'uxv-pair-')), '.cache');
    const before = join(root, 'before');
    const after = join(root, 'after');
    run(before, { 'a.same--open--x': 100, 'b.changed--open--x': 100, 'c.gone--open--x': 100 });
    run(after, { 'a.same--open--x': 100, 'b.changed--open--x': 180, 'd.new--open--x': 100 });
    const out = join(root, 'pair');

    const result = pairRuns(before, after, out);

    expect(result).toEqual({
      changed: ['b.changed--open--x'],
      same: ['a.same--open--x'],
      onlyBefore: ['c.gone--open--x'],
      onlyAfter: ['d.new--open--x'],
    });
    const html = readFileSync(join(out, 'pair-01.html'), 'utf8');
    expect(html.indexOf('b.changed--open--x')).toBeLessThan(html.indexOf('a.same--open--x'));
    expect(html).toContain('before/b.changed--open--x.png');
    expect(html).toContain('after/b.changed--open--x.png');
    expect(html).toMatch(/changed[^<]*16 pixels/);
    const index = readFileSync(join(out, 'index.html'), 'utf8');
    expect(index).toContain('c.gone--open--x');
    expect(index).toContain('d.new--open--x');
    expect(existsSync(join(out, 'before', 'a.same--open--x.png'))).toBe(true);
    expect(existsSync(join(out, 'after', 'b.changed--open--x.png'))).toBe(true);
    expect(existsSync(join(out, '.uxv-out'))).toBe(true);
  });

  test('UXV-008 a pair sheet holds at most 8 pictures (4 pairs), and one index links every sheet in order', () => {
    const root = join(mkdtempSync(join(tmpdir(), 'uxv-pair-')), '.cache');
    const names = Array.from({ length: 9 }, (_, at) => `p${at}.x--open--x`);
    run(join(root, 'before'), Object.fromEntries(names.map((name) => [name, 100])));
    run(join(root, 'after'), Object.fromEntries(names.map((name) => [name, 120])));
    const out = join(root, 'pair');

    pairRuns(join(root, 'before'), join(root, 'after'), out);

    const sheets = readdirSync(out)
      .filter((file) => /^pair-\d+\.html$/.test(file))
      .sort();
    expect(sheets).toEqual(['pair-01.html', 'pair-02.html', 'pair-03.html']);
    for (const sheet of sheets) expect(readFileSync(join(out, sheet), 'utf8').match(/<img /g)!.length).toBeLessThanOrEqual(8);
    const links = [...readFileSync(join(out, 'index.html'), 'utf8').matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    expect(links).toEqual(sheets);
  });

  test('UXV-008 the output folder follows the safety rule of capture.ts', () => {
    expect(() => pairRuns('a', 'b', join(import.meta.dir, 'not-a-cache', 'pair'))).toThrow(/inside a .cache folder/);
  });

  test('XR-05 the parts of a page taller than the window are paired too, so the part a fix changed shows its change', () => {
    const root = join(mkdtempSync(join(tmpdir(), 'uxv-pair-')), '.cache');
    const page = 'lesson.ld-edges.reading--x';
    run(join(root, 'before'), { [page]: 100 }, { [page]: [100, 100] });
    run(join(root, 'after'), { [page]: 100 }, { [page]: [100, 180] });
    const out = join(root, 'pair');

    const result = pairRuns(join(root, 'before'), join(root, 'after'), out);

    expect(result.changed).toEqual([`${page}--part-3`]);
    expect(result.same).toEqual([page, `${page}--part-2`]);
    expect(existsSync(join(out, 'before', `${page}--part-3.png`))).toBe(true);
    expect(readFileSync(join(out, 'pair-01.html'), 'utf8')).toContain(`after/${page}--part-3.png`);
  });

  test('XR-05 --only pairs just the named captures and their parts, so one folder holds the surface of one finding', () => {
    const root = join(mkdtempSync(join(tmpdir(), 'uxv-pair-')), '.cache');
    run(join(root, 'before'), { 'a.page--x': 100, 'b.other--x': 100 }, { 'a.page--x': [100] });
    run(join(root, 'after'), { 'a.page--x': 100, 'b.other--x': 180 }, { 'a.page--x': [180] });

    const result = pairRuns(join(root, 'before'), join(root, 'after'), join(root, 'pair'), ['a.page--x']);

    expect(result).toEqual({ changed: ['a.page--x--part-2'], same: ['a.page--x'], onlyBefore: [], onlyAfter: [] });
  });
});
