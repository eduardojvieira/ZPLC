import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { splitFBIdentifier } from './fbLabel';

describe('LD function-block labels', () => {
  it('preserves segment order in at most two bounded lines', () => {
    expect(splitFBIdentifier('COMM_PUBLISH')).toEqual(['COMM', 'PUBLISH']);
    expect(splitFBIdentifier('AWS_FLEET_PROVISION')).toEqual(['AWS_FLEET', 'PROVISION']);
    const lines = splitFBIdentifier('COMMUNICATION_PUBLISHER_LONG_NAME');
    expect(lines).toHaveLength(2);
    expect(lines.every((line) => line.length <= 10)).toBe(true);
    expect(lines.at(-1)).toEndWith('…');
  });

  it('keeps type, instance, and live-value rows in distinct fixed-box bands', () => {
    const source = readFileSync(join(import.meta.dir, 'LDElement.tsx'), 'utf8');
    // Four rows of 11px text, 13px apart, fill the 56px box; every row is set at the text floor (DESIGN.md, UXV F-032).
    expect(source).toContain('const FB_ROWS = 4;');
    expect(source).toContain('const FB_ROW = 13;');
    expect(source).toContain('const rowY = (row: number) => FB_BOX_Y + 11 + (row + Math.floor((FB_ROWS - used) / 2)) * FB_ROW;');
    expect(source).toContain('fontSize={LABEL_FONT_SIZE}');
    expect(source).not.toMatch(/fontSize=\{(?:[0-9]|10)\}/);
    expect(source).toContain('y1={rowY(headerRows - 1) + 3}');
  });
});
