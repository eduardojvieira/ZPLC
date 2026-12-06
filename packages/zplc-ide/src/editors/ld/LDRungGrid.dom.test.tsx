import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { setupDom } from '../../test/dom';
import type { LDRung } from '../../models/ld';

const dom = await setupDom();
const { default: LDRungGrid } = await import('./LDRungGrid');

// An 8-column rung: a contact in column 0, a function block in 6, a coil in 7 (the reading fixture).
const fixture = join(import.meta.dir, '../../learn/reading/fixtures/off-delay.ld.json');
const rung = (JSON.parse(readFileSync(fixture, 'utf8')) as { rungs: LDRung[] }).rungs[0]!;
const VIEW = 590;
let restore: PropertyDescriptor | undefined;
beforeEach(() => {
  restore = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => VIEW });
});
afterEach(() => {
  if (restore) Object.defineProperty(HTMLElement.prototype, 'clientWidth', restore);
});

const coilTransform = (container: HTMLElement) => container.querySelector('[data-ld-cell="0,7"] g[transform]')!.getAttribute('transform');

describe('the Ladder editor keeps its 80-px cells in a narrow view (previous behaviour of the rung width)', () => {
  for (const readOnly of [false, true]) {
    it(`a ${readOnly ? 'read-only' : 'editable'} editor rung stays as wide as its content and scrolls`, async () => {
      const { container } = dom.render(<LDRungGrid rung={rung} readOnly={readOnly} onChange={() => undefined} />);
      await dom.waitFor(() => expect(container.querySelector('svg')!.getAttribute('width')).toBe('700'));
      const svg = container.querySelector('svg')!;
      expect(svg.getAttribute('style')).toContain('min-width: 700');
      expect(svg.parentElement!.className).toContain('overflow-x-auto');
      expect(coilTransform(container)).toBe('translate(560, 0)');
    });
  }
});

describe('a rung fitted to its view (the Learn figures)', () => {
  const coilX = async (fitted: LDRung) => {
    const { container } = dom.render(<LDRungGrid rung={fitted} readOnly fit />);
    await dom.waitFor(() => expect(container.querySelector('svg')!.getAttribute('width')).toBe(String(VIEW)));
    return coilTransform(container);
  };

  it('narrows the 5 empty columns to share the room: the coil ends inside the view', async () => {
    // 590 - 60 px of rails and padding = 530; 3 drawn cells take 240, the 5 empty columns 58 each
    expect(await coilX(rung)).toBe('translate(450, 0)');
  });

  it('keeps the columns under a branch whole and narrows only the others', async () => {
    const branches = [{ id: 'b', startCol: 2, endCol: 3, rows: [0] }];
    // 5 kept cells take 400, the 3 other empty columns share 130 (43 each)
    expect(await coilX({ ...rung, branches })).toBe('translate(449, 0)');
  });
});
