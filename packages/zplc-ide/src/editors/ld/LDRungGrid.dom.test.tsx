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

describe('a rung in the Ladder editor beside the plant (R4-06)', () => {
  /** The right edge of the coil of a rung of `elements` contacts and a coil, on the screen, in a view of VIEW pixels. */
  const coilEdge = async (contacts: number, fit: 'editor' | 'view') => {
    const cells = rung.grid![0]!.map((_, col) => {
      const type = col === 7 ? 'coil' : 'contact_no';
      return { element: col < contacts || col === 7 ? { id: `e${col}`, type, variable: 'A', row: 0, col } : null, hasWire: true };
    });
    const drawn = { ...rung, grid: [cells] } as LDRung;
    const { container } = dom.render(<LDRungGrid rung={drawn} onChange={() => undefined} fit={fit} />);
    await dom.waitFor(() => expect(container.querySelector('svg')!.getAttribute('width')).not.toBe('700'));
    const svg = container.querySelector('svg')!;
    const box = svg.getAttribute('viewBox')?.split(' ').map(Number);
    const scale = box ? Number(svg.getAttribute('width')) / box[2]! : 1;
    return { scale, edge: (16 + Number(/translate\(([\d.]+)/.exec(coilTransform(container)!)![1]) + 80) * scale };
  };

  it('narrows its empty columns, and nothing is smaller, while the elements fit', async () => {
    const { scale, edge } = await coilEdge(4, 'editor');
    expect(scale).toBe(1);
    expect(edge).toBeLessThanOrEqual(VIEW);
  });

  it('is drawn a little smaller when they do not, and Fit to view draws any rung whole', async () => {
    for (const fit of ['editor', 'view'] as const) {
      const { scale, edge } = await coilEdge(7, fit);
      expect(scale).toBeLessThan(1);
      expect(edge).toBeLessThanOrEqual(VIEW);
    }
  });
});

describe('an item dropped on a taken cell (R4-03)', () => {
  it('reaches the editor with that cell: a branch goes around the element, and the rest is refused there', () => {
    const dropped: unknown[] = [];
    const { container } = dom.render(
      <LDRungGrid rung={rung} onChange={() => undefined} onInsert={(item, row, col) => dropped.push([item.type, row, col])} />,
    );
    const contact = container.querySelector('[data-ld-cell="0,0"] [data-ld-element-id]')!;
    const drag = (type: string) => {
      const event = new window.Event(type, { bubbles: true, cancelable: true });
      const data = JSON.stringify({ type: 'branch', category: 'structure' });
      const getData = (kind: string) => (kind === 'application/zplc-ld-element' ? data : '');
      Object.assign(event, { dataTransfer: { types: ['application/zplc-ld-element'], getData, dropEffect: 'copy' } });
      dom.act(() => void contact.dispatchEvent(event));
    };
    drag('dragover');
    drag('drop');
    expect(dropped).toEqual([['branch', 0, 0]]);
  });
});

describe('a rung drawn with no fit', () => {
  for (const readOnly of [false, true]) {
    it(`a ${readOnly ? 'read-only' : 'editable'} rung stays as wide as its content and scrolls`, async () => {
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
    const { container } = dom.render(<LDRungGrid rung={fitted} readOnly fit="columns" />);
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
