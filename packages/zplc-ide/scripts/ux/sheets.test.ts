import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { MAX_SHEET_BYTES, writeSheets } from './sheets';

const MB = 1024 * 1024;

/** An output folder inside a `.cache` folder, with one picture file of each given size. */
function folder(sizes: number[]) {
  const out = join(mkdtempSync(join(tmpdir(), 'uxv-sheets-')), '.cache', 'out');
  mkdirSync(out, { recursive: true });
  const items = sizes.map((size, at) => {
    const src = `p${at}.png`;
    writeFileSync(join(out, src), Buffer.alloc(size));
    return { title: `picture ${at}`, pictures: [{ src, label: `p${at}` }] };
  });
  return { out, items };
}

describe('sheets under 8 MB with their pictures (F-073)', () => {
  test('a new sheet starts before the pictures would reach 8 MB, and a sheet still holds at most 8', () => {
    const { out, items } = folder([3 * MB, 3 * MB, 3 * MB, ...Array<number>(9).fill(1024)]);
    const sheets = writeSheets(out, 'sheet-3d', '3D', items);
    expect(sheets.map((sheet) => sheet.pictures)).toEqual([2, 8, 2]);
    for (const sheet of sheets) {
      const html = readFileSync(join(out, sheet.file), 'utf8');
      const pictures = [...html.matchAll(/src="([^"]+)"/g)].map((match) => statSync(join(out, match[1]!)).size);
      expect(statSync(join(out, sheet.file)).size + pictures.reduce((sum, size) => sum + size, 0)).toBeLessThan(MAX_SHEET_BYTES);
    }
  });

  test('a single picture of 8 MB or more fails, and the error names it', () => {
    const { out, items } = folder([1024, MAX_SHEET_BYTES]);
    expect(() => writeSheets(out, 'sheet-3d', '3D', items)).toThrow(/p1\.png .*8 MB/);
  });
});

describe('fact lines are not shown as defects (F-073)', () => {
  test('a fact line carries no defect styling; a defect line keeps it', () => {
    const { out } = folder([1024]);
    const item = { title: 'frame', facts: ['scene merge-lines; shape 480x640'], lines: ['clip: button: cut'] };
    const [sheet] = writeSheets(out, 'sheet-x', 'X', [{ ...item, pictures: [{ src: 'p0.png', label: 'p0' }] }]);
    const html = readFileSync(join(out, sheet!.file), 'utf8');
    expect(html).toContain('<p class="fact">scene merge-lines; shape 480x640</p>');
    expect(html).not.toContain('<li>scene merge-lines');
    expect(html).toContain('<li>clip: button: cut</li>');
    // only list items of a changed section are red
    expect(html).toMatch(/\.changed li\{color:#a00\}/);
    expect(html).not.toMatch(/\.fact\{[^}]*color:#a00/);
  });
});
