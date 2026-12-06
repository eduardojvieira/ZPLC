import { describe, expect, test } from 'bun:test';

import { decodePng, type Png } from './compare';
import { causeOf, encodePng, triptych, type PageFacts } from './regionCause';

/** A picture of one grey level, with rectangles of other levels. */
const picture = (level: number, blocks: Array<[number, number, number, number, number]> = [], width = 100, height = 60): Png => {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const block = blocks.find(([bx, by, bw, bh]) => x >= bx && x < bx + bw && y >= by && y < by + bh);
      const shade = block ? block[4] : level;
      data.set([shade, shade, shade, 255], (y * width + x) * 4);
    }
  return { width, height, data };
};
const none: PageFacts = { boxes: [], scrolls: [] };

describe('a changed region is given a concrete cause from the pictures and the facts of both pages', () => {
  test('a change of at most 2 of 255 is rasterization, invisible', () => {
    const cause = causeOf(picture(40), picture(40, [[10, 10, 2, 2, 41]]), { x: 10, y: 10, width: 2, height: 2 }, none, none);
    expect(cause).toEqual({ kind: 'rasterization', text: 'rasterization: at most 1 of 255 on 4 pixels, invisible' });
  });

  test('the same drawing a few pixels away is a shift, with its offset', () => {
    const before = picture(0, [[20, 20, 10, 6, 200]]);
    const after = picture(0, [[23, 20, 10, 6, 200]]);
    expect(causeOf(before, after, { x: 20, y: 20, width: 13, height: 6 }, none, none)).toEqual({
      kind: 'shift',
      text: 'shift: the same drawing moved by (3, 0) px',
    });
  });

  test('a strip at the right edge of a scrolled element is its scrollbar, with the scroll of both pages', () => {
    const facts = (height: number): PageFacts => ({
      boxes: [],
      scrolls: [{ name: 'div#editor-panel', rect: { x: 0, y: 0, width: 100, height: 60 }, top: 0, height, client: 60 }],
    });
    const cause = causeOf(
      picture(0, [[94, 5, 6, 30, 90]]),
      picture(0, [[94, 5, 6, 20, 90]]),
      { x: 94, y: 25, width: 6, height: 10 },
      facts(90),
      facts(120),
    );
    expect(cause).toEqual({
      kind: 'scrollbar',
      text: 'scrollbar of div#editor-panel: scroll top 0 and 0, content height 90 and 120 px',
    });
  });

  test('an element whose text differs between the pages is a text change, quoted', () => {
    const facts = (text: string): PageFacts => ({
      boxes: [{ name: 'section[data-status]', rect: { x: 0, y: 0, width: 100, height: 20 }, text }],
      scrolls: [],
    });
    const cause = causeOf(
      picture(0, [[5, 5, 30, 8, 200]]),
      picture(0, [[5, 5, 60, 8, 200]]),
      { x: 35, y: 5, width: 30, height: 8 },
      facts('Running Scan 10 ms'),
      facts('Running slower than real time Scan 10 ms'),
    );
    expect(cause).toEqual({
      kind: 'text',
      text: 'text of section[data-status]: "Running Scan 10 ms" and "Running slower than real time Scan 10 ms"',
    });
  });

  test('a scrollbar that differs names the elements one page holds and the other does not', () => {
    const facts = (height: number, boxes: PageFacts['boxes']): PageFacts => ({
      boxes,
      scrolls: [{ name: 'div[data-preferences-document]', rect: { x: 0, y: 0, width: 100, height: 60 }, top: 0, height, client: 60 }],
    });
    const p = { name: 'section#mcp > p', rect: { x: 0, y: 70, width: 50, height: 32 } };
    const pre = { name: 'section#mcp > div > pre', rect: { x: 0, y: 80, width: 50, height: 252 } };
    const cause = causeOf(
      picture(0, [[94, 5, 6, 30, 90]]),
      picture(0, [[94, 5, 6, 20, 90]]),
      { x: 94, y: 25, width: 6, height: 10 },
      facts(90, [p]),
      facts(350, [pre]),
    );
    expect(cause.text).toBe(
      'scrollbar of div[data-preferences-document]: scroll top 0 and 0, content height 90 and 350 px; ' +
        'only in the first: section#mcp > p (50x32); only in the second: section#mcp > div > pre (50x252)',
    );
  });

  test('an element over the region in one page only is said so, with its text', () => {
    const notice = { name: '[data-notification]', rect: { x: 0, y: 0, width: 60, height: 30 }, text: 'Running in simulation' };
    const cause = causeOf(
      picture(0, [[5, 5, 40, 20, 200]]),
      picture(0),
      { x: 5, y: 5, width: 40, height: 20 },
      { boxes: [notice], scrolls: [] },
      none,
    );
    expect(cause).toEqual({ kind: 'presence', text: 'only in the first: [data-notification] "Running in simulation"' });
  });

  test('an element that sits elsewhere or has another size in the other page is a layout change, with both boxes', () => {
    const at = (x: number): PageFacts => ({ boxes: [{ name: 'th', rect: { x, y: 10, width: 30, height: 12 } }], scrolls: [] });
    const cause = causeOf(
      picture(0, [[20, 10, 20, 12, 150]]),
      picture(0, [[22, 10, 20, 12, 151]]),
      { x: 20, y: 10, width: 22, height: 12 },
      at(20),
      at(21.5),
    );
    expect(cause).toEqual({ kind: 'layout', text: 'layout of th: (20,10 30x12) and (21.5,10 30x12)' });
  });

  test('anything else stays to explain', () => {
    expect(causeOf(picture(0), picture(0, [[5, 5, 8, 8, 200]]), { x: 5, y: 5, width: 8, height: 8 }, none, none)).toEqual({
      kind: 'to explain',
      text: 'to explain: up to 200 of 255 on 64 pixels',
    });
  });
});

describe('a changed region is shown as a crop: before, after and their difference, zoomed', () => {
  test('the crop holds the three panels side by side and round-trips as a PNG', () => {
    const crop = triptych(picture(10), picture(10, [[50, 30, 2, 2, 250]]), { x: 50, y: 30, width: 2, height: 2 });
    expect(crop.height).toBeGreaterThan(2);
    expect(crop.width).toBeGreaterThan(3 * crop.height - 1);
    const back = decodePng(encodePng(crop));
    expect(back.width).toBe(crop.width);
    expect([...back.data]).toEqual([...crop.data]);
  });
});
