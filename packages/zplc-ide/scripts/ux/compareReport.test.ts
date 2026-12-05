import { describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

import { compareReport } from './compareReport';
import { manifestText, type CaptureRecord } from './manifest';

/** A PNG of one grey level (8 bits RGBA, filter 0). */
function png(level: number): Buffer {
  const raw = Buffer.alloc((4 * 4 + 1) * 4);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) raw.set([level, level, level, 255], y * 17 + 1 + x * 4);
  const chunk = (type: string, body: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'ascii');
    return Buffer.concat([head, body, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(4, 0);
  ihdr.writeUInt32BE(4, 4);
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
  condition: name.split('--')[2]!,
  file: `${name}.png`,
  measures: { elements: 0, controls: 0, texts: 0, focusChecked: 0, focusUnchecked: 0, scene: 'none' },
  defects: [],
  canvases: [],
  unchecked: [],
});

function run(folder: string, build: string, pictures: Record<string, number>) {
  mkdirSync(folder, { recursive: true });
  for (const [name, level] of Object.entries(pictures)) writeFileSync(join(folder, `${name}.png`), png(level));
  writeFileSync(join(folder, 'manifest.json'), manifestText(Object.keys(pictures).map(record), [], [], [], {}, { build }));
}

describe('the comparison of two runs, kept (owner rule 3 of L1254)', () => {
  test('UXV-008 every changed capture by surface, with the findings that name its surface or "unnamed", and its pair sheets', () => {
    const root = join(mkdtempSync(join(tmpdir(), 'uxv-compare-')), '.cache');
    const dir = join(root, 'review');
    mkdirSync(dir, { recursive: true });
    const index = join(dir, 'uxv-index.json');
    const finding = { kind: 'clip', pattern: 'p', conditions: [], records: 1, measureBefore: [], source: 'x', state: 'open' };
    writeFileSync(
      index,
      JSON.stringify({
        runs: [],
        findings: [
          { ...finding, id: 'F-001', surfaces: ['dialog.palette'] },
          { ...finding, id: 'F-002', surfaces: ['dialog.palette', 'shell.status'], mergedInto: 'F-001' },
        ],
      }),
    );
    const a = join(root, 'a');
    const b = join(root, 'b');
    run(a, 'aaaaaaaaa111', { 'dialog.palette--open--en': 100, 'shell.status--idle--en': 100, 'shell.rail--idle--en': 100 });
    run(b, 'bbbbbbbbb222', { 'dialog.palette--open--en': 150, 'shell.status--idle--en': 160, 'shell.rail--idle--en': 100 });

    const written = compareReport(a, b, index);

    expect(written).toBe(join(dir, 'compare-aaaaaaaaa-bbbbbbbbb.md'));
    const markdown = readFileSync(written, 'utf8');
    expect(markdown).toMatch(/## dialog\.palette\n\nNamed by: F-001\n\n- dialog\.palette--open--en: changed/);
    expect(markdown).toMatch(/## shell\.status\n\nNamed by: unnamed \(UXV-008\)\n\n- shell\.status--idle--en: changed/);
    expect(markdown).not.toContain('shell.rail--idle--en');
    const side = join(dir, 'compare-aaaaaaaaa-bbbbbbbbb');
    const sheets = readdirSync(side).filter((file) => /^pair-\d+\.html$/.test(file));
    expect(sheets).toEqual(['pair-01.html']);
    const sheet = readFileSync(join(side, 'pair-01.html'), 'utf8');
    expect(sheet).toContain('before/dialog.palette--open--en.png');
    expect(sheet).not.toContain('shell.rail');
    expect(existsSync(join(side, 'index.html'))).toBe(true);

    expect(() => compareReport(a, b, index)).toThrow(/already exists/);
  });
});
