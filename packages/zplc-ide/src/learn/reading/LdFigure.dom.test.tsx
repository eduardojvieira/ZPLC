import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { setupDom } from '../../test/dom';
import { OFF_DELAY, OFF_DELAY_SRC } from './fixtures/blocks';
import { LdFigure } from './LdFigure';

const dom = await setupDom();

// happy-dom lays nothing out: every element reports the width of the reading column (UXV learn.reading, 590-616 px).
const COLUMN = 590;
let restore: PropertyDescriptor | undefined;
beforeEach(() => {
  restore = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => COLUMN });
});
afterEach(() => {
  if (restore) Object.defineProperty(HTMLElement.prototype, 'clientWidth', restore);
});

/** The left edge of the drawn element in a cell, in SVG pixels from the left of the rung. */
const cellX = (container: HTMLElement, cell: string): number => {
  const outer = container.querySelector(`[data-ld-cell="${cell}"]`)!;
  const inner = outer.querySelector('g[transform]')!.getAttribute('transform')!;
  const offset = outer.parentElement!.getAttribute('transform')!;
  const x = (transform: string) => Number(/translate\(([-\d.]+)/.exec(transform)![1]);
  return x(offset) + x(inner);
};

describe('a Ladder figure fits its reading column (UXV learn.reading scroll)', () => {
  it('UXV-004 an 8-column rung is drawn within the column, the coil in view, at full text size', async () => {
    const { container } = dom.render(<LdFigure data={{ src: OFF_DELAY_SRC }} files={{ [OFF_DELAY_SRC]: OFF_DELAY }} />);
    await dom.waitFor(() => expect(Number(container.querySelector('svg')!.getAttribute('width'))).toBeLessThanOrEqual(COLUMN));
    const svg = container.querySelector('svg')!;
    // the coil (last column) ends inside the column
    expect(cellX(container, '0,7') + 80).toBeLessThanOrEqual(COLUMN);
    // the order of the elements stays: contact, function block, coil
    expect(cellX(container, '0,0')).toBeLessThan(cellX(container, '0,6'));
    expect(cellX(container, '0,6')).toBeLessThan(cellX(container, '0,7'));
    // nothing is scaled down, so no text is drawn under its own size (DESIGN.md: 11px floor)
    expect(svg.getAttribute('viewBox')).toBeNull();
    expect(svg.getAttribute('style') ?? '').not.toContain('min-width: 700');
  });
});
