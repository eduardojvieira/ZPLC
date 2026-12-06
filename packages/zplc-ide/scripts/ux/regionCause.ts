/**
 * The cause of a region of changed pixels between two pictures of one step (spec 014 UXV-004, owner L1366 item 2: every
 * difference is a finding to explain), read from the pictures and from what each page recorded of itself:
 *
 *   rasterization  every changed pixel moves by at most 2 of 255: the edge of a rounded corner or border drawn a hair apart
 *   shift          the same drawing a few pixels away, found by moving one picture over the other
 *   scrollbar      a strip at the right edge of an element that scrolls: the two pages scrolled, or held, a different height
 *   text           an element over the region whose text differs between the two pages, quoted
 *   presence       an element over the region that one page shows and the other does not (a notice, a section)
 *   layout         an element over the region that sits elsewhere or has another size in the other page
 *   to explain     none of these: the largest change and the count of changed pixels, for a person to read
 *
 * `triptych` makes the crop a reader checks it with: before, after and their difference (amplified), side by side, zoomed.
 * Nothing is masked; the cause is evidence beside the pictures, never a reason to hide them.
 */
import { deflateSync } from 'node:zlib';

import type { Png } from './compare';
import type { Rect } from './measurement';

/** An element of a page with its box and, for a landmark, its visible text. */
export interface FactBox {
  name: string;
  rect: Rect;
  text?: string;
}
/** An element that scrolls: its box, how far it is scrolled, the height of its content and of its view. */
export interface Scroll {
  name: string;
  rect: Rect;
  top: number;
  height: number;
  client: number;
}
export interface PageFacts {
  boxes: FactBox[];
  scrolls: Scroll[];
}
export type CauseKind = 'rasterization' | 'shift' | 'scrollbar' | 'layout' | 'presence' | 'text' | 'to explain';
export interface Cause {
  kind: CauseKind;
  text: string;
}

/** The most a channel moves in a change nobody sees: the rasterization of an edge. */
const INVISIBLE = 2;
/** How far a shift is looked for, in pixels each way, and the largest region it is looked for in. */
const SHIFT = 8;
const SHIFT_AREA = 60_000;
/** The width of the strip at the right edge of a scrolled element that is its scrollbar. */
const SCROLLBAR = 12;

const delta = (a: Png, b: Png, x: number, y: number, u = x, v = y): number => {
  const p = (y * a.width + x) * 4;
  const q = (v * b.width + u) * 4;
  return Math.max(Math.abs(a.data[p]! - b.data[q]!), Math.abs(a.data[p + 1]! - b.data[q + 1]!), Math.abs(a.data[p + 2]! - b.data[q + 2]!));
};
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const area = (rect: Rect) => rect.width * rect.height;
const quote = (text: string) => JSON.stringify(text.replace(/\s+/g, ' ').trim().slice(0, 80));
/** How far an element may sit from its twin in the other page and still be the same element. */
const TWIN = 40;
/** The element of the other page with the same name nearest to `box`, within TWIN pixels, or undefined. */
const twinOf = (box: FactBox, others: FactBox[]): FactBox | undefined =>
  others
    .filter(
      (other) => other.name === box.name && Math.abs(other.rect.x - box.rect.x) <= TWIN && Math.abs(other.rect.y - box.rect.y) <= TWIN,
    )
    .sort((p, q) => Math.hypot(p.rect.x - box.rect.x, p.rect.y - box.rect.y) - Math.hypot(q.rect.x - box.rect.x, q.rect.y - box.rect.y))[0];
const round = (value: number) => Math.round(value * 10) / 10;
const boxText = (rect: Rect) => `(${round(rect.x)},${round(rect.y)} ${round(rect.width)}x${round(rect.height)})`;
const size = (rect: Rect) => `${round(rect.width)}x${round(rect.height)}`;
/** The names an element list holds more often than the other one, each with the size of its first box. */
const extra = (mine: FactBox[], theirs: FactBox[]) => {
  const left = [...theirs];
  return mine.filter((box) => {
    const at = left.findIndex((other) => other.name === box.name);
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
};

/** The offset that lays `a` over `b` inside the region (every changed pixel then within the invisible step), or undefined. */
function shiftOf(a: Png, b: Png, rect: Rect): [number, number] | undefined {
  if (area(rect) > SHIFT_AREA) return undefined;
  const offsets: Array<[number, number]> = [];
  for (let dy = -SHIFT; dy <= SHIFT; dy++) for (let dx = -SHIFT; dx <= SHIFT; dx++) if (dx !== 0 || dy !== 0) offsets.push([dx, dy]);
  offsets.sort((p, q) => Math.abs(p[0]) + Math.abs(p[1]) - (Math.abs(q[0]) + Math.abs(q[1])));
  for (const [dx, dy] of offsets) {
    let fits = true;
    for (let y = rect.y; fits && y < rect.y + rect.height; y++)
      for (let x = rect.x; x < rect.x + rect.width; x++) {
        const [u, v] = [x - dx, y - dy];
        if (u < 0 || v < 0 || u >= a.width || v >= a.height || delta(a, b, u, v, x, y) > INVISIBLE) {
          fits = false;
          break;
        }
      }
    if (fits) return [dx, dy];
  }
  return undefined;
}

/** The cause of the changed pixels of `rect` between picture `a` (with the facts of its page) and picture `b`. */
export function causeOf(a: Png, b: Png, rect: Rect, factsA: PageFacts, factsB: PageFacts): Cause {
  let changed = 0;
  let most = 0;
  for (let y = rect.y; y < rect.y + rect.height; y++)
    for (let x = rect.x; x < rect.x + rect.width; x++) {
      const moved = delta(a, b, x, y);
      if (moved > 0) changed++;
      most = Math.max(most, moved);
    }
  if (most <= INVISIBLE) return { kind: 'rasterization', text: `rasterization: at most ${most} of 255 on ${changed} pixels, invisible` };
  const bar = (facts: PageFacts) =>
    facts.scrolls.find(
      (scroll) =>
        rect.width <= SCROLLBAR &&
        overlaps(scroll.rect, rect) &&
        rect.x >= scroll.rect.x + scroll.rect.width - SCROLLBAR &&
        rect.x + rect.width <= scroll.rect.x + scroll.rect.width,
    );
  const [barA, barB] = [bar(factsA), bar(factsB)];
  if (barA || barB) {
    const name = (barA ?? barB)!.name;
    const other = (facts: PageFacts) => facts.scrolls.find((scroll) => scroll.name === name);
    const [sa, sb] = [other(factsA), other(factsB)];
    const read = (pick: (scroll: Scroll) => number) => `${sa ? pick(sa) : 'none'} and ${sb ? pick(sb) : 'none'}`;
    // what the content holds in one page and not the other, inside the element that scrolls
    const within = (facts: PageFacts) =>
      facts.boxes.filter((box) => {
        const scroll = (barA ?? barB)!.rect;
        return box.rect.x >= scroll.x && box.rect.x < scroll.x + scroll.width && box.text === undefined;
      });
    const listed = (boxes: FactBox[]) =>
      boxes
        .slice(0, 3)
        .map((box) => `${box.name} (${size(box.rect)})`)
        .join(', ');
    const [onlyA, onlyB] = [extra(within(factsA), within(factsB)), extra(within(factsB), within(factsA))];
    const differs = [
      onlyA.length > 0 ? `only in the first: ${listed(onlyA)}` : '',
      onlyB.length > 0 ? `only in the second: ${listed(onlyB)}` : '',
    ].filter(Boolean);
    return {
      kind: 'scrollbar',
      text:
        `scrollbar of ${name}: scroll top ${read((s) => Math.round(s.top))}, content height ${read((s) => s.height)} px` +
        (differs.length > 0 ? `; ${differs.join('; ')}` : ''),
    };
  }
  // the smallest element over the region whose text is not the same on the two pages
  const texts = factsA.boxes
    .filter((box) => box.text !== undefined && overlaps(box.rect, rect))
    .flatMap((box) => {
      const twin = factsB.boxes.find((other) => other.name === box.name && other.text !== undefined && overlaps(other.rect, rect));
      return twin && twin.text !== box.text ? [{ box, twin }] : [];
    })
    .sort((p, q) => area(p.box.rect) - area(q.box.rect));
  if (texts.length > 0) {
    const { box, twin } = texts[0]!;
    return { kind: 'text', text: `text of ${box.name}: ${quote(box.text!)} and ${quote(twin.text!)}` };
  }
  // an element over the region in one page only: the smallest of them
  const alone = [
    ...factsA.boxes.filter((box) => overlaps(box.rect, rect) && !twinOf(box, factsB.boxes)).map((box) => ['first', box] as const),
    ...factsB.boxes.filter((box) => overlaps(box.rect, rect) && !twinOf(box, factsA.boxes)).map((box) => ['second', box] as const),
  ].sort((p, q) => area(p[1].rect) - area(q[1].rect));
  if (alone.length > 0) {
    const [which, box] = alone[0]!;
    return { kind: 'presence', text: `only in the ${which}: ${box.name}${box.text ? ` ${quote(box.text)}` : ''}` };
  }
  // an element over the region that sits elsewhere or has another size: the smallest of them
  const moved = factsA.boxes
    .filter((box) => overlaps(box.rect, rect))
    .flatMap((box) => {
      const twin = twinOf(box, factsB.boxes)!;
      const apart = (['x', 'y', 'width', 'height'] as const).some((key) => Math.abs(box.rect[key] - twin.rect[key]) >= 0.5);
      return apart ? [{ box, twin }] : [];
    })
    .sort((p, q) => area(p.box.rect) - area(q.box.rect));
  if (moved.length > 0) {
    const { box, twin } = moved[0]!;
    return { kind: 'layout', text: `layout of ${box.name}: ${boxText(box.rect)} and ${boxText(twin.rect)}` };
  }
  const shift = shiftOf(a, b, rect);
  if (shift) return { kind: 'shift', text: `shift: the same drawing moved by (${shift[0]}, ${shift[1]}) px` };
  return { kind: 'to explain', text: `to explain: up to ${most} of 255 on ${changed} pixels` };
}

/** Before, after and their difference (each channel times 8), side by side with a red gap, around `rect` with a margin, zoomed. */
export function triptych(a: Png, b: Png, rect: Rect, margin = 12): Png {
  const x0 = Math.max(0, rect.x - margin);
  const y0 = Math.max(0, rect.y - margin);
  const w = Math.min(a.width, rect.x + rect.width + margin) - x0;
  const h = Math.min(a.height, rect.y + rect.height + margin) - y0;
  const zoom = Math.max(1, Math.min(8, Math.floor(320 / Math.max(w, h))));
  const gap = 4;
  const width = 3 * w * zoom + 2 * gap;
  const height = h * zoom;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([255, 0, 0, 255], (y * width + x) * 4);
  for (let panel = 0; panel < 3; panel++)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const at = ((y0 + y) * a.width + x0 + x) * 4;
        const colour =
          panel === 0
            ? [a.data[at]!, a.data[at + 1]!, a.data[at + 2]!]
            : panel === 1
              ? [b.data[at]!, b.data[at + 1]!, b.data[at + 2]!]
              : [0, 1, 2].map((channel) => Math.min(255, Math.abs(a.data[at + channel]! - b.data[at + channel]!) * 8));
        for (let zy = 0; zy < zoom; zy++)
          for (let zx = 0; zx < zoom; zx++)
            data.set([...colour, 255], ((y * zoom + zy) * width + panel * (w * zoom + gap) + x * zoom + zx) * 4);
      }
  return { width, height, data };
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: Buffer) => {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/** An 8-bit RGBA PNG of the picture (filter 0), which decodePng reads back. */
export function encodePng(picture: Png): Buffer {
  const raw = Buffer.alloc((picture.width * 4 + 1) * picture.height);
  for (let y = 0; y < picture.height; y++)
    raw.set(picture.data.subarray(y * picture.width * 4, (y + 1) * picture.width * 4), y * (picture.width * 4 + 1) + 1);
  const chunk = (type: string, body: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'ascii');
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(picture.width, 0);
  ihdr.writeUInt32BE(picture.height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
