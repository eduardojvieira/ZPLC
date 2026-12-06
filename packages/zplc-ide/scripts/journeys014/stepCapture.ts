/**
 * Every step of the golden journeys 1, 3, 4 and 5 captured and measured (spec 014 UXV-004; owner L1366 item 2), in en and es, on
 * the development host and on the packaged app, and each step of one set against the same step of the other:
 *
 *   ZPLC_JOURNEY_CAPTURE=<run> [ZPLC_JOURNEY_LOCALE=es] [ZPLC_JOURNEY_EXECUTABLE=<exe>] bun run smoke:journeys
 *   bun run capture:journeys-report <folder>        (<folder> holds the runs dev-en, packaged-en, dev-es and packaged-es)
 *
 * A journey calls `await stepShot(app, <journey>, <step>, <label>)` at each step. With ZPLC_JOURNEY_CAPTURE unset that does nothing.
 * Set, it saves `j<journey>-s<NN>.png` in the run folder and adds one record to its `manifest.json`: the journey, the step, the
 * label, the locale, `dev` or `packaged`, the build commit, what the detectors of scripts/ux found (UXV-004) and which of the seven
 * surfaces the page shows (`surfacesIn`). The page scripts are the functions of scripts/ux injected as source: nothing is imported
 * from /src, so a step is captured on a packaged app as on the development host. A picture already in the folder is refused: every
 * run gets a new folder (owner rule L1254). The focus pass of capture:uxv is not run, because it would move the journey's focus.
 *
 * The report writes `<folder>/differences.md`: one row per step and locale, `same` or `differs` under the rule of compare.ts with
 * its measure, the detector records of each run and an explanation left as "to explain"; beside it the paged pair sheets of pair.ts
 * (`pairs-en/`, `pairs-es/`, at most 8 pictures a sheet) and the coverage of the seven surfaces over every manifest of the folder.
 * Live content (the 3D plant, a clock) may differ from run to run: a `dev-en-repeat` run of the same build is set against dev-en and
 * its differences are listed, never masked. A folder that already holds a report is refused.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { translate } from '../../src/i18n/translate';
import { journeyExecutable, type App } from '../journeyApp';
import { clippersOf, findTextOutOfBox } from '../textFit';
import { buildSha, STILL } from '../ux/capture';
import { detectDefects, type Defect } from '../ux/detectors';
import { collectMeasurement, type Measurement, type Rect } from '../ux/measurement';
import { decodePng, type Png } from '../ux/compare';
import { pairVerdicts, writePairSheets } from '../ux/pair';
import { causeOf, encodePng, triptych, type FactBox, type Scroll } from '../ux/regionCause';
import { assertFreshOut, writeIndex, writeSheets, type SheetItem } from '../ux/sheets';
import { journeyLocale, type JourneyLocale } from './persona';

/** The seven surfaces the four journeys must show at least once between them (owner L1366 item 2). */
export const SURFACES = [
  'text-editor',
  'graphical-editor',
  'reading-figure',
  'guide-check',
  'plant-running',
  'preferences',
  'assistant',
] as const;
export type StepSurface = (typeof SURFACES)[number];

/** An element of the page by its name, its box in picture pixels and, for a landmark, its visible text. */
export type Box = FactBox;

export interface StepRecord {
  /** `j<journey>-s<NN>` (or `j<journey>-s<NN>-<what>` for an extra picture of a step), the name pair.ts pairs the runs by. */
  name: string;
  file: string;
  journey: number;
  step: number | string;
  label: string;
  locale: JourneyLocale;
  build: 'dev' | 'packaged';
  commit: string;
  surfaces: string[];
  defects: Defect[];
  /** The 3D canvases in the picture: the tolerance of compare.ts applies inside them. */
  canvases: Rect[];
  /** The elements that are live by nature (`pageBoxes`): a difference only inside them is live content. */
  live: Box[];
  /** Every measured element and landmark of the page: what a changed region is traced to. */
  boxes: Box[];
  /** The elements that scroll, with how far and how high: a scrollbar that differs is read from them. */
  scrolls?: Scroll[];
  /** The page held still before its picture: how many pictures it took, in how long, and whether it did hold still. */
  settle?: { settled: boolean; pictures: number; ms: number };
  /** What the journey saw at this step that a finding needs (a notice over a control, and so on). */
  evidence?: Record<string, unknown>;
}

/**
 * Runs in the page (injected as source): the elements that are live by nature, which change from run to run with no defect (the
 * time of an Output line, the measured latency of the connection test, the caret of an editor, the 3D canvas), and the landmarks a
 * changed region is traced to where the measurement skips (editors, diagrams, canvases) or groups (panels, regions).
 */
export function pageBoxes(): { live: Box[]; landmarks: Box[]; scrolls: Scroll[] } {
  const LIVE: Array<[string, string]> = [
    ['Output clock', '[data-output-level] > div > span:first-of-type:not([data-output-hidden])'],
    ['connection time', '[data-assistant-settings] p[role="status"]'],
    ['editor caret', '.monaco-editor .cursor'],
    ['3D canvas', '[data-plant-canvas]'],
    // a running program: the values drawn after its lines, the samples the Trace counts, the state the status line reads (Running,
    // or Running slower than real time when the computer is loaded)
    ['inline live values', '.monaco-editor [class*="inline-debug-value"]'],
    ['Trace sample count', '#console-tab-trace'],
    ['operational status', '[data-status-line] > :not(:first-child)'],
    // the values of the Live I/O faceplate; its columns follow the width of the values, so the whole table moves with them
    ['Live I/O values', '[data-faceplate] table'],
  ];
  const LANDMARKS = [
    '.monaco-editor',
    '.react-flow',
    '[data-ld-rung-id]',
    '[data-plant-canvas]',
    '[data-notification]',
    '[data-external-notice]',
    '[role="tabpanel"]',
    '[role="region"]',
    '[role="toolbar"]',
    '[role="dialog"]',
    '[data-sidebar-kind]',
    '[data-editor-group]',
    '#editor-panel',
    '#editor-panel-second',
    '[data-object-navigator]',
    '[data-plant-document]',
    '[data-status-line]',
  ];
  const boxesOf = (name: string, elements: Element[]): Box[] =>
    elements
      .map((element) => {
        const b = element.getBoundingClientRect();
        return { name, rect: { x: b.x, y: b.y, width: b.width, height: b.height } };
      })
      .filter((box) => box.rect.width > 0 && box.rect.height > 0);
  const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
  // what a live element reads: a table row by row and cell by cell, a field its value, anything else its visible text
  const textOf = (element: Element) =>
    element instanceof HTMLTableElement
      ? [...element.rows].map((row) => [...row.cells].map((cell) => flat(cell.textContent ?? '')).join(' | ')).join(' / ')
      : element instanceof HTMLInputElement
        ? element.value
        : flat((element as HTMLElement).innerText ?? element.textContent ?? '').slice(0, 300);
  const withText = (name: string, elements: Element[]) =>
    elements.flatMap((element) => boxesOf(name, [element]).map((box) => ({ ...box, text: textOf(element) })));
  // the scripted model of journey 4 listens on a free port of this computer, another one in each run (proven by dev-en-repeat)
  const endpoint = [...document.querySelectorAll<HTMLInputElement>('[data-assistant-settings] input')].filter((input) =>
    /^http:\/\/127\.0\.0\.1:\d+/.test(input.value),
  );
  return {
    live: [
      ...LIVE.flatMap(([name, selector]) => withText(name, [...document.querySelectorAll(selector)])),
      ...withText('endpoint of the scripted model', endpoint),
    ],
    landmarks: LANDMARKS.flatMap((selector) =>
      [...document.querySelectorAll(selector)].flatMap((element) =>
        boxesOf(selector, [element]).map((box) => ({
          ...box,
          text: ((element as HTMLElement).innerText ?? element.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 300),
        })),
      ),
    ),
    scrolls: [...document.querySelectorAll('*')]
      .filter((element) => {
        const style = getComputedStyle(element);
        const overflow = style.overflowY || style.overflow;
        return (overflow === 'auto' || overflow === 'scroll') && element.scrollHeight > element.clientHeight + 1;
      })
      .flatMap((element) => {
        const data = [...element.attributes].find((attribute) => attribute.name.startsWith('data-'))?.name;
        const name = `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : data ? `[${data}]` : ''}`;
        return boxesOf(name, [element]).map((box) => ({
          ...box,
          top: element.scrollTop,
          height: element.scrollHeight,
          client: element.clientHeight,
        }));
      }),
  };
}

export type DifferenceClass =
  | { kind: 'same' }
  | { kind: 'live'; elements: string[] }
  | { kind: 'antialias' | 'to explain'; live: string[]; regions: Array<{ rect: Rect; under: string }> };

/** The largest change of a channel an antialiased pixel may show: a border drawn a little lighter or darker, not another colour. */
const AA_DELTA = 64;
const brightness = (picture: Png, x: number, y: number) => {
  const at = (y * picture.width + x) * 4;
  return picture.data[at]! * 0.29889531 + picture.data[at + 1]! * 0.58662247 + picture.data[at + 2]! * 0.11448223;
};
const sameColour = (picture: Png, x: number, y: number, u: number, v: number) => {
  const [p, q] = [(y * picture.width + x) * 4, (v * picture.width + u) * 4];
  return [0, 1, 2, 3].every((channel) => picture.data[p + channel] === picture.data[q + channel]);
};
/** Whether a pixel has more than two neighbours of its very colour (a pixel on the border of the picture counts one). */
function manySiblings(picture: Png, x: number, y: number): boolean {
  let same = x === 0 || y === 0 || x === picture.width - 1 || y === picture.height - 1 ? 1 : 0;
  for (let v = Math.max(y - 1, 0); v <= Math.min(y + 1, picture.height - 1); v++)
    for (let u = Math.max(x - 1, 0); u <= Math.min(x + 1, picture.width - 1); u++)
      if ((u !== x || v !== y) && sameColour(picture, x, y, u, v) && ++same > 2) return true;
  return false;
}
/**
 * The antialiasing test of pixelmatch (Vysniauskas, "Anti-aliased pixel and intensity slope detector", 2009), without its package:
 * the pixel lies between a darker and a lighter neighbour, has at most two neighbours of its own brightness, and its darkest or its
 * lightest neighbour sits in a flat area (more than two neighbours of its colour) in both pictures: the soft border of an edge.
 */
function onEdge(picture: Png, other: Png, x: number, y: number): boolean {
  let zeroes = x === 0 || y === 0 || x === picture.width - 1 || y === picture.height - 1 ? 1 : 0;
  let [min, max, minX, minY, maxX, maxY] = [0, 0, 0, 0, 0, 0];
  const centre = brightness(picture, x, y);
  for (let v = Math.max(y - 1, 0); v <= Math.min(y + 1, picture.height - 1); v++)
    for (let u = Math.max(x - 1, 0); u <= Math.min(x + 1, picture.width - 1); u++) {
      if (u === x && v === y) continue;
      const delta = brightness(picture, u, v) - centre;
      if (delta === 0) {
        if (++zeroes > 2) return false;
      } else if (delta < min) [min, minX, minY] = [delta, u, v];
      else if (delta > max) [max, maxX, maxY] = [delta, u, v];
    }
  if (min === 0 || max === 0) return false;
  return (
    (manySiblings(picture, minX, minY) && manySiblings(other, minX, minY)) ||
    (manySiblings(picture, maxX, maxY) && manySiblings(other, maxX, maxY))
  );
}
/** A changed pixel that is antialias: a small change of its channels, on the soft border of an edge in either picture. */
function antialiased(a: Png, b: Png, x: number, y: number): boolean {
  const at = (y * a.width + x) * 4;
  for (let channel = 0; channel < 4; channel++) if (Math.abs(a.data[at + channel]! - b.data[at + channel]!) > AA_DELTA) return false;
  return onEdge(a, b, x, y) || onEdge(b, a, x, y);
}

/** Pixels on a side of a cell of the grid changed pixels are grouped on; cells that touch make one region. */
const CELL = 8;
/** A live box takes one pixel more on each side: antialiased text bleeds over its box. */
const inside = (x: number, y: number, rect: Rect) =>
  x >= rect.x - 1 && x < rect.x + rect.width + 1 && y >= rect.y - 1 && y < rect.y + rect.height + 1;
const area = (rect: Rect) => rect.width * rect.height;
const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** The element a region is traced to: the smallest box that holds it, else the one that covers most of it. */
function under(region: Rect, boxes: Box[]): string {
  const holding = boxes.filter((box) => overlap(box.rect, region) === area(region));
  if (holding.length > 0) return holding.reduce((a, b) => (area(b.rect) < area(a.rect) ? b : a)).name;
  const most = boxes.reduce<Box | undefined>((a, b) => (overlap(b.rect, region) > (a ? overlap(a.rect, region) : 0) ? b : a), undefined);
  return most?.name ?? 'no measured element';
}

/**
 * The class of a difference between two pictures of a step: `live` when every changed pixel is inside an element live by nature
 * (named), `antialias` when every other changed pixel is the soft border of an edge drawn a little lighter or darker (`antialiased`),
 * else `to explain` with each region of changed pixels outside them (touching cells of 8 px make one region) and the
 * element under it. Nothing is masked: the pictures are read as they are.
 */
export function classifyDifference(a: Png, b: Png, live: Box[], boxes: Box[]): DifferenceClass {
  if (a.width !== b.width || a.height !== b.height)
    return {
      kind: 'to explain',
      live: [],
      regions: [{ rect: { x: 0, y: 0, width: a.width, height: a.height }, under: 'the pictures differ in size' }],
    };
  const liveHit = new Set<string>();
  const cells = new Map<number, { x0: number; y0: number; x1: number; y1: number }>();
  const columns = Math.ceil(a.width / CELL);
  let changed = false;
  let explained = true;
  for (let y = 0; y < a.height; y++)
    for (let x = 0; x < a.width; x++) {
      const at = (y * a.width + x) * 4;
      if (
        a.data[at] === b.data[at] &&
        a.data[at + 1] === b.data[at + 1] &&
        a.data[at + 2] === b.data[at + 2] &&
        a.data[at + 3] === b.data[at + 3]
      )
        continue;
      changed = true;
      const holder = live.find((box) => inside(x, y, box.rect));
      if (holder) {
        liveHit.add(holder.name);
        continue;
      }
      if (explained && !antialiased(a, b, x, y)) explained = false;
      const key = Math.floor(y / CELL) * columns + Math.floor(x / CELL);
      const cell = cells.get(key);
      if (!cell) cells.set(key, { x0: x, y0: y, x1: x, y1: y });
      else Object.assign(cell, { x0: Math.min(cell.x0, x), y0: Math.min(cell.y0, y), x1: Math.max(cell.x1, x), y1: Math.max(cell.y1, y) });
    }
  if (!changed) return { kind: 'same' };
  const elements = [...liveHit].sort();
  if (cells.size === 0) return { kind: 'live', elements };
  const regions: Rect[] = [];
  const seen = new Set<number>();
  for (const start of cells.keys()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const bounds = { ...cells.get(start)! };
    for (const queue = [start]; queue.length > 0;) {
      const key = queue.pop()!;
      const [row, column] = [Math.floor(key / columns), key % columns];
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const next = (row + dy) * columns + column + dx;
          if (column + dx < 0 || column + dx >= columns || seen.has(next) || !cells.has(next)) continue;
          seen.add(next);
          queue.push(next);
          const cell = cells.get(next)!;
          Object.assign(bounds, {
            x0: Math.min(bounds.x0, cell.x0),
            y0: Math.min(bounds.y0, cell.y0),
            x1: Math.max(bounds.x1, cell.x1),
            y1: Math.max(bounds.y1, cell.y1),
          });
        }
    }
    regions.push({ x: bounds.x0, y: bounds.y0, width: bounds.x1 - bounds.x0 + 1, height: bounds.y1 - bounds.y0 + 1 });
  }
  regions.sort((p, q) => p.y - q.y || p.x - q.x);
  return {
    kind: explained ? 'antialias' : 'to explain',
    live: elements,
    regions: regions.map((rect) => ({ rect, under: under(rect, boxes) })),
  };
}

/**
 * What a live element may change from run to run: a number, a time, a count, TRUE or FALSE. Its other words may not, and an IEC
 * address (%QX0.1, %IW2) is matched first so that it is kept whole: another address is another element, not another value.
 */
const VALUE = /(%[IQM][XBWDL]?\d+(?:\.\d+)*)|\b(?:TRUE|FALSE)\b|\d+(?:[.,:]\d+)*/g;
const masked = (text: string) => text.replace(VALUE, (_match, address: string | undefined) => address ?? '#');
/** The header of the Value column of the Live I/O faceplate, in both languages. */
const VALUE_COLUMN = new Set((['en', 'es'] as const).map((locale) => translate(locale, 'faceplate.colValue')));
/** The Live I/O table masks its Value column only (the column its header row names); every other cell stays as read. */
const maskedTable = (text: string) => {
  const rows = text.split(' / ').map((row) => row.split(' | '));
  const column = rows[0]?.findIndex((cell) => VALUE_COLUMN.has(cell)) ?? -1;
  return rows.map((row, at) => row.map((cell, i) => (at > 0 && i === column ? masked(cell) : cell)).join(' | ')).join(' / ');
};
/** The live elements whose other words are a state of the program or the plant, not a text. */
const STATES = new Set(['operational status', 'Live I/O values', '3D canvas', 'Trace sample count']);
/** A 3D canvas whose brightness varies less than this (a variance, in levels squared) is blank: one colour, no scene drawn. */
const BLANK_VARIANCE = 4;
const varianceIn = (picture: Png, rect: Rect) => {
  const [x0, y0] = [Math.max(0, Math.floor(rect.x)), Math.max(0, Math.floor(rect.y))];
  const [x1, y1] = [Math.min(picture.width, Math.ceil(rect.x + rect.width)), Math.min(picture.height, Math.ceil(rect.y + rect.height))];
  let [n, sum, squares] = [0, 0, 0];
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const level = brightness(picture, x, y);
      [n, sum, squares] = [n + 1, sum + level, squares + level * level];
    }
  return n === 0 ? 0 : squares / n - (sum / n) ** 2;
};
const union = (p: Rect, q: Rect): Rect => {
  const [x, y] = [Math.min(p.x, q.x), Math.min(p.y, q.y)];
  return { x, y, width: Math.max(p.x + p.width, q.x + q.width) - x, height: Math.max(p.y + p.height, q.y + q.height) - y };
};
export interface LiveFault {
  kind: 'state' | 'text';
  rect: Rect;
  text: string;
}
/**
 * What the live elements of two pictures of a step may not differ in. Each is paired with the one of the same name and order in the
 * other run; its text may change only in its values (VALUE): the status line its numbers, the Live I/O table its value cells, never
 * its rows, names, addresses or columns. A live element shown in one run only is a state; a 3D canvas must not be blank in either.
 */
export function liveFaults(a: Png, liveA: Box[], b: Png, liveB: Box[]): LiveFault[] {
  const faults: LiveFault[] = [];
  const names = [...new Set([...liveA, ...liveB].map((box) => box.name))];
  for (const name of names) {
    const [mine, theirs] = [liveA.filter((box) => box.name === name), liveB.filter((box) => box.name === name)];
    const kind = STATES.has(name) ? 'state' : 'text';
    for (let at = 0; at < Math.max(mine.length, theirs.length); at++) {
      const [p, q] = [mine[at], theirs[at]];
      if (!p || !q) {
        faults.push({ kind: 'state', rect: (p ?? q)!.rect, text: `state of ${name}: shown in the ${p ? 'first' : 'second'} run only` });
        continue;
      }
      const mask = name === 'Live I/O values' ? maskedTable : masked;
      const [x, y] = [mask(p.text ?? ''), mask(q.text ?? '')];
      if (x !== y)
        faults.push({ kind, rect: union(p.rect, q.rect), text: `${kind} of ${name}: ${JSON.stringify(x)} and ${JSON.stringify(y)}` });
      if (name !== '3D canvas') continue;
      for (const [picture, box, which] of [
        [a, p, 'first'],
        [b, q, 'second'],
      ] as const) {
        const variance = varianceIn(picture, box.rect);
        if (variance < BLANK_VARIANCE)
          faults.push({
            kind: 'state',
            rect: box.rect,
            text: `state of 3D canvas: blank in the ${which} run (variance ${Math.round(variance)})`,
          });
      }
    }
  }
  return faults;
}

/** The box of the pixels that differ inside `rect`, or undefined when none does. */
function changedIn(a: Png, b: Png, rect: Rect): Rect | undefined {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1];
  for (let y = Math.max(0, Math.floor(rect.y)); y < Math.min(a.height, Math.ceil(rect.y + rect.height)); y++)
    for (let x = Math.max(0, Math.floor(rect.x)); x < Math.min(a.width, Math.ceil(rect.x + rect.width)); x++) {
      const at = (y * a.width + x) * 4;
      if ([0, 1, 2, 3].every((c) => a.data[at + c] === b.data[at + c])) continue;
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    }
  return x1 < 0 ? undefined : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/**
 * Runs in the page (injected as source, so it uses nothing but its argument): which of the seven surfaces the page shows, in their
 * order. The markers are the data attributes of the components (screens.md, ux/capture.ts markerOf), in neither language.
 * ponytail: presence in the DOM, not geometry; a surface mounted but scrolled away would count. Measure boxes if that happens.
 */
export function surfacesIn(root: Document): string[] {
  const has = (selector: string) => root.querySelector(selector) !== null;
  const tabs = [...root.querySelectorAll('[id^="editor-tab-"][aria-selected="true"]')].map((tab) => tab.id);
  const program = [...root.querySelectorAll('.monaco-editor .view-line')].some(
    (line) => !line.closest('.monaco-diff-editor') && (line.textContent ?? '').trim() !== '',
  );
  const seen: Array<[string, boolean]> = [
    ['text-editor', program && tabs.some((id) => /^editor-tab-file:.*\.(st|il)$/i.test(id))],
    [
      'graphical-editor',
      tabs.some((id) => /^editor-tab-file:.*\.(ld|fbd|sfc)\.json$/i.test(id)) && has('[data-ld-toolbox], [data-ld-rung-id], .react-flow'),
    ],
    ['reading-figure', has('[data-reading-page] figure')],
    ['guide-check', has('[data-sidebar-kind] [data-learn-grade="passed"], [data-sidebar-kind] [data-learn-grade="failed"]')],
    [
      'plant-running',
      has('[data-plant-document]:not([data-visible="false"]) [data-plant-canvas]') && !has('[data-plant-unbound], [data-plant-editor]'),
    ],
    ['preferences', tabs.includes('editor-tab-preferences') && has('[data-preferences-document]')],
    ['assistant', has('[data-sidebar-kind] #agent-mode-ask')],
  ];
  return seen.filter(([, shows]) => shows).map(([surface]) => surface);
}

/** The steps that show each surface (by name, once each), and the surfaces no step shows. */
export function coverage(records: Array<Pick<StepRecord, 'name' | 'surfaces'>>): {
  seen: Record<StepSurface, string[]>;
  missing: StepSurface[];
} {
  const seen = Object.fromEntries(
    SURFACES.map((surface) => [
      surface,
      [...new Set(records.filter((record) => record.surfaces.includes(surface)).map((record) => record.name))].sort(),
    ]),
  ) as Record<StepSurface, string[]>;
  return { seen, missing: SURFACES.filter((surface) => seen[surface].length === 0) };
}

const STILL_ID = 'jrn-step-still';
/** What an editor or a plant shows while it loads, in both languages and as Monaco says it: a step waits it out. */
const LOADING = [
  ...(['en', 'es'] as const).flatMap((locale) => [translate(locale, 'workbench.editor.loading'), translate(locale, 'plant.panel.loading')]),
  'Loading...',
];
/** Runs in the page (injected as source): whether an element with no child shows one of the loading texts. */
export function loadingShown(texts: string[]): boolean {
  return [...document.querySelectorAll('body *')].some(
    (element) => element.children.length === 0 && texts.includes((element.textContent ?? '').trim()) && element.getClientRects().length > 0,
  );
}
/** How long a step waits for its page to hold still, and the time between two of its pictures. */
const SETTLE_MS = 8_000;
const SETTLE_STEP_MS = 300;
const still = (on: boolean) =>
  on
    ? `(() => { const s = document.createElement('style'); s.id = '${STILL_ID}'; s.textContent = ${JSON.stringify(STILL)}; ` +
      `document.head.append(s); return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))); })()`
    : `document.getElementById('${STILL_ID}')?.remove()`;
/** The strips that scroll sideways on purpose, as capture.ts names them: the editor tabs and a long rung. */
const strips = (locale: JourneyLocale) => [
  `[role="tablist"][aria-label=${JSON.stringify(translate(locale, 'workbench.editor.views'))}]`,
  '[data-ld-rung-id] .overflow-x-auto',
];

const manifestOf = (folder: string): { captures: StepRecord[] } =>
  existsSync(join(folder, 'manifest.json')) ? JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')) : { captures: [] };

/** Captures and measures one step of a journey into ZPLC_JOURNEY_CAPTURE; nothing when it is unset. */
export async function stepShot(
  app: App,
  journey: number,
  step: number | string,
  label: string,
  env: Record<string, string | undefined> = process.env,
  evidence?: Record<string, unknown>,
): Promise<void> {
  const folder = env.ZPLC_JOURNEY_CAPTURE;
  if (!folder) return;
  const name = `j${journey}-s${typeof step === 'number' ? String(step).padStart(2, '0') : step}`;
  const file = `${name}.png`;
  if (existsSync(join(folder, file))) throw new Error(`${file} is already in ${folder}: every run gets a new folder (L1254)`);
  mkdirSync(folder, { recursive: true });
  const locale = journeyLocale(env);
  // motion and the caret stand still for the picture only (the rule of capture:uxv); the style is taken away right after
  await app.eval(still(true));
  let shot: { data: string };
  let settle: NonNullable<StepRecord['settle']>;
  let page: Omit<Measurement, 'textOutOfBox'>;
  let textOutOfBox: string[];
  let surfaces: string[];
  let canvases: Rect[];
  let boxes: ReturnType<typeof pageBoxes>;
  try {
    // the page holds still first: a plant still loading, an editor still colouring its words or a notice still sliding in would
    // make a picture of a moment, not of the step; live content (a clock, the 3D plant) may go on moving
    const live = (await app.eval<ReturnType<typeof pageBoxes>>(`(${pageBoxes.toString()})()`))?.live ?? [];
    const picture = async () => (await app.cdp.command('Page.captureScreenshot', { format: 'png' })) as { data: string };
    const started = Date.now();
    shot = await picture();
    settle = { settled: false, pictures: 1, ms: 0 };
    while (Date.now() - started < SETTLE_MS) {
      await Bun.sleep(SETTLE_STEP_MS);
      const next = await picture();
      settle.pictures++;
      const kind = classifyDifference(
        decodePng(Buffer.from(shot.data, 'base64')),
        decodePng(Buffer.from(next.data, 'base64')),
        live,
        [],
      ).kind;
      shot = next;
      const loading = await app.eval<boolean>(`(${loadingShown.toString()})(${JSON.stringify(LOADING)})`);
      if ((kind === 'same' || kind === 'live' || kind === 'antialias') && !loading) {
        settle.settled = true;
        break;
      }
    }
    settle.ms = Date.now() - started;
    // the boxes first, right after the last picture: a notice that leaves a moment later is still in the record
    boxes = await app.eval(`(${pageBoxes.toString()})()`);
    page = await app.eval(`(${collectMeasurement.toString()})(${JSON.stringify({ locale, focus: false })}, ${clippersOf.toString()})`);
    textOutOfBox = await app.eval<string[]>(`(${findTextOutOfBox.toString()})(${JSON.stringify(strips(locale))})`);
    surfaces = await app.eval<string[]>(`(${surfacesIn.toString()})(document)`);
    canvases = await app.eval<Rect[]>(
      `[...document.querySelectorAll('[data-plant-canvas]')].map((c) => { const b = c.getBoundingClientRect(); ` +
        `return { x: b.x, y: b.y, width: b.width, height: b.height }; })`,
    );
  } finally {
    await app.eval(still(false));
  }
  writeFileSync(join(folder, file), Buffer.from(shot.data, 'base64'));
  const record: StepRecord = {
    name,
    file,
    journey,
    step,
    label,
    locale,
    build: journeyExecutable(env) ? 'packaged' : 'dev',
    commit: buildSha(),
    surfaces,
    // an app surface is judged by its window, as capture:uxv judges it
    defects: detectDefects({ ...page, textOutOfBox, page: undefined }),
    canvases,
    live: boxes.live,
    boxes: [...page.elements.map((element) => ({ name: element.name, rect: element.rect })), ...boxes.landmarks],
    scrolls: boxes.scrolls ?? [],
    settle,
    ...(evidence ? { evidence } : {}),
  };
  const manifest = manifestOf(folder);
  manifest.captures.push(record);
  writeFileSync(join(folder, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}

const RUNS = ['dev-en', 'packaged-en', 'dev-es', 'packaged-es'] as const;
const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const records = (defects: Defect[] | undefined) =>
  defects === undefined ? 'not captured' : defects.length === 0 ? 'none' : defects.map((d) => `${d.kind} ${d.where}`).join('; ');
const measure = (text: string) => (text.startsWith('changed: ') ? `differs: ${text.slice('changed: '.length)}` : 'same');
const SHOWN_REGIONS = 8;
/** A step that shows a 3D canvas: its pictures are read even when they are the same, since a canvas blank in both is no scene. */
const hasCanvas = (...records: Array<StepRecord | undefined>) =>
  records.some((record) => record?.live?.some((box) => box.name === '3D canvas'));
/** Says which run of a pair did not hold still before its picture, or nothing when both did. */
const unsettled = (a: StepRecord | undefined, b: StepRecord | undefined, labels: [string, string]) => {
  const runs = [a, b].flatMap((record, at) => (record?.settle?.settled === false ? [labels[at]!] : []));
  return runs.length === 0 ? '' : `not settled after ${SETTLE_MS / 1000} s in ${runs.join(' and ')}`;
};
const flagged = (flag: string, explanation: string) => (flag ? (explanation ? `${flag}; ${explanation}` : flag) : explanation);
/** The class of a row: the weightiest cause among its regions, in this order from the lightest. */
const RANK = ['live', 'antialias', 'rasterization', 'shift', 'layout', 'scrollbar', 'presence', 'state', 'text', 'to explain'] as const;
/** The causes a crop may draw in the neutral tone of "same": nothing a person would see as another page. */
const NEUTRAL = new Set<RowKind>(['live', 'antialias', 'rasterization', 'scrollbar']);
type RowKind = (typeof RANK)[number];
const overlapping = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
/** Where the crops of a pair go: the folder, the prefix of their files and the items of their sheets. */
interface Crops {
  out: string;
  prefix: string;
  labels: [string, string];
  items: SheetItem[];
}
/**
 * The regions cell and the explanation cell of a pair that differs, from the pictures and the facts of both records: each region of
 * changed pixels with its cause (regionCause.ts), and whether the same region also differs between two development runs (`repeat`).
 * Each region leaves its crop (before, after, difference) in `crops`.
 */
function explain(
  runA: string,
  a: StepRecord,
  runB: string,
  b: StepRecord,
  crops?: Crops,
  repeat: Rect[] = [],
): { kind: RowKind; regions: string; explanation: string; rects: Rect[] } {
  const pictureA = decodePng(readFileSync(join(runA, a.file)));
  const pictureB = decodePng(readFileSync(join(runB, b.file)));
  const found = classifyDifference(pictureA, pictureB, [...(a.live ?? []), ...(b.live ?? [])], a.boxes ?? b.boxes ?? []);
  // a live element differs only in its values; any other change of it is a state or a text, with its crop, never live
  const faults = liveFaults(pictureA, a.live ?? [], pictureB, b.live ?? []);
  if (found.kind === 'same' && faults.length === 0)
    return { kind: 'to explain', regions: 'no pixel differs', explanation: 'to explain', rects: [] };
  const facts = (record: StepRecord) => ({ boxes: record.boxes ?? [], scrolls: record.scrolls ?? [] });
  const crop = (rect: Rect, title: string, lines: string[], kind: RowKind) => {
    if (!crops) return;
    const file = `${crops.prefix}-${a.name}-${crops.items.filter((item) => item.title.startsWith(`${a.name} `)).length + 1}.png`;
    writeFileSync(join(crops.out, file), encodePng(triptych(pictureA, pictureB, rect)));
    crops.items.push({
      title,
      lines,
      pictures: [{ src: file, label: `${crops.labels[0]} | ${crops.labels[1]} | difference x8` }],
      tone: NEUTRAL.has(kind) ? 'same' : 'changed',
    });
  };
  if (found.kind === 'live' && faults.length === 0) {
    // a live row has its crops too: one for each live element whose pixels changed
    const hit = found.elements.flatMap((name) => {
      const where = [...(a.live ?? []), ...(b.live ?? [])].filter((box) => box.name === name).map((box) => box.rect);
      const changed = changedIn(pictureA, pictureB, where.reduce(union));
      return changed ? [{ name, changed }] : [];
    });
    hit.forEach(({ name, changed }, at) =>
      crop(changed, `${a.name} region ${at + 1} of ${hit.length}`, [`live: ${name} (only its values differ)`], 'live'),
    );
    return { kind: 'live', regions: '', explanation: `live: ${found.elements.join(', ')}`, rects: [] };
  }
  const regions = found.kind === 'live' || found.kind === 'same' ? [] : found.regions;
  const changes = [
    ...regions.map(({ rect, under }) => ({
      rect,
      under,
      cause:
        found.kind === 'antialias'
          ? { kind: 'antialias' as const, text: 'antialias: the soft border of an edge drawn a little apart' }
          : causeOf(pictureA, pictureB, rect, facts(a), facts(b)),
    })),
    ...faults.map((fault) => ({ rect: fault.rect, under: fault.text.slice(fault.kind.length + 4).split(':')[0]!, cause: fault })),
  ];
  const causes = changes.map(({ rect, under, cause }, at) => {
    const twice = repeat.some((other) => overlapping(other, rect)) ? ', also differs dev vs dev' : '';
    const text = `(${rect.x},${rect.y} ${rect.width}x${rect.height}) ${cause.text}${twice}`;
    crop(rect, `${a.name} region ${at + 1} of ${changes.length}`, [text, `under ${under}`], cause.kind as RowKind);
    return { kind: cause.kind as RowKind, text };
  });
  const kind = causes.reduce<RowKind>((most, cause) => (RANK.indexOf(cause.kind) > RANK.indexOf(most) ? cause.kind : most), 'live');
  const ordered = [...causes].sort((p, q) => RANK.indexOf(q.kind) - RANK.indexOf(p.kind));
  const shown = ordered.slice(0, SHOWN_REGIONS).map((cause) => cause.text);
  const rest = ordered.slice(SHOWN_REGIONS);
  if (rest.length > 0) {
    const tally = RANK.map((name) => [name, rest.filter((cause) => cause.kind === name).length] as const).filter(([, n]) => n > 0);
    shown.push(`and ${rest.length} more regions: ${tally.map(([name, n]) => `${name} x${n}`).join(', ')}`);
  }
  // a live element that broke its rule is a change above, not live content
  const broken = new Set(changes.slice(regions.length).map(({ under }) => under));
  const live = (found.kind === 'live' ? found.elements : found.kind === 'same' ? [] : found.live).filter((name) => !broken.has(name));
  if (live.length > 0) shown.push(`also live: ${live.join(', ')}`);
  const listed = changes
    .slice(0, SHOWN_REGIONS)
    .map(({ rect, under }) => `(${rect.x},${rect.y} ${rect.width}x${rect.height}) under ${under}`);
  if (changes.length > SHOWN_REGIONS) listed.push(`and ${changes.length - SHOWN_REGIONS} more regions`);
  if (live.length > 0) listed.push(`also live: ${live.join(', ')}`);
  return { kind, regions: listed.join('; '), explanation: `${kind}: ${shown.join('; ')}`, rects: changes.map(({ rect }) => rect) };
}

/** Writes `<folder>/differences.md` and the pair sheets of each locale; returns the counts of the rows by kind. */
export function journeysReport(folder: string): {
  same: number;
  live: number;
  antialias: number;
  rasterization: number;
  shift: number;
  scrollbar: number;
  layout: number;
  presence: number;
  state: number;
  text: number;
  toExplain: number;
  onlyOne: number;
  /** Rows of which a step did not hold still within SETTLE_MS in either run: flagged, never silently compared. */
  notSettled: number;
  notRun: string[];
} {
  const report = join(folder, 'differences.md');
  if (existsSync(report)) throw new Error(`${folder} already holds a report (differences.md): every run gets a new folder (L1254)`);
  const present = (run: string) => existsSync(join(folder, run, 'manifest.json'));
  const notRun = RUNS.filter((run) => !present(run));
  const counts = {
    same: 0,
    live: 0,
    antialias: 0,
    rasterization: 0,
    shift: 0,
    scrollbar: 0,
    layout: 0,
    presence: 0,
    state: 0,
    text: 0,
    toExplain: 0,
    onlyOne: 0,
    notSettled: 0,
  };
  const cropsOut = join(folder, 'crops');
  assertFreshOut(cropsOut);
  mkdirSync(cropsOut, { recursive: true });
  const sheets: ReturnType<typeof writeSheets> = [];
  // the regions that differ between two development runs, by step: a region found there too is run-to-run, not the build
  const repeat = join(folder, 'dev-en-repeat');
  const repeatRects = new Map<string, Rect[]>();
  const hasRepeat = present('dev-en') && existsSync(join(repeat, 'manifest.json'));
  const repeatRows: string[] = [];
  if (hasRepeat) {
    const { verdicts } = pairVerdicts(join(folder, 'dev-en'), repeat);
    const first = new Map(manifestOf(join(folder, 'dev-en')).captures.map((c) => [c.name, c]));
    const second = new Map(manifestOf(repeat).captures.map((c) => [c.name, c]));
    const crops: Crops = { out: cropsOut, prefix: 'repeat', labels: ['dev-en', 'dev-en-repeat'], items: [] };
    for (const name of [...verdicts.keys()].sort()) {
      const { same, text } = verdicts.get(name)!;
      const read = !same || hasCanvas(first.get(name), second.get(name));
      const explained = read ? explain(join(folder, 'dev-en'), first.get(name)!, repeat, second.get(name)!, crops) : undefined;
      const found = same && !explained?.rects.length ? { regions: '', explanation: '', rects: [] } : explained!;
      repeatRects.set(name, found.rects);
      const flag = unsettled(first.get(name), second.get(name), ['dev-en', 'dev-en-repeat']);
      repeatRows.push(`| ${name} | ${cell(measure(text))} | ${cell(found.regions)} | ${cell(flagged(flag, found.explanation))} |`);
    }
    sheets.push(...writeSheets(cropsOut, 'repeat', 'Crops: dev-en against dev-en-repeat', crops.items));
  }
  const lines = [
    '# Golden journeys: each step on the development host against the packaged app',
    '',
    `Folder: ${folder}. Rule: compare.ts (every pixel outside the 3D canvases equal; inside, at most 2 of 255 on 0.1 %).`,
    'A difference whose changed pixels are all inside elements live by nature is "live: <element>"; any other gives each region of',
    'changed pixels outside them its cause (scripts/ux/regionCause.ts): rasterization, shift, scrollbar, text, or "to explain".',
    'A live element may differ only in its values (numbers, times, TRUE/FALSE); other words, a row, or a blank 3D canvas are a',
    '"state" or a "text". A region that also differs between two development runs says so. Each changed region, live ones too,',
    'has its crop in crops/ (dev | packaged | difference x8, at most 8 a sheet). A step that did not hold still within 8 s is',
    'flagged "not settled". The pictures are not masked.',
    '',
  ];
  for (const locale of ['en', 'es'] as const) {
    const dev = join(folder, `dev-${locale}`);
    const packaged = join(folder, `packaged-${locale}`);
    lines.push(`## ${locale}`, '');
    if (!present(`dev-${locale}`) || !present(`packaged-${locale}`)) {
      lines.push(`dev-${locale} and packaged-${locale}: not captured (${notRun.join(', ')} missing)`, '');
      continue;
    }
    const { verdicts, changed, same, onlyBefore, onlyAfter } = pairVerdicts(dev, packaged);
    const out = join(folder, `pairs-${locale}`);
    assertFreshOut(out);
    writePairSheets(
      dev,
      packaged,
      out,
      [...changed, ...same],
      verdicts,
      `<p>dev-${locale} (before) against packaged-${locale} (after)</p>`,
    );
    const crops: Crops = { out: cropsOut, prefix: locale, labels: [`dev-${locale}`, `packaged-${locale}`], items: [] };
    const devSteps = new Map(manifestOf(dev).captures.map((c) => [c.name, c]));
    const packagedSteps = new Map(manifestOf(packaged).captures.map((c) => [c.name, c]));
    lines.push(
      `Pair sheets: pairs-${locale}/index.html`,
      '',
      '| Step | Label | Verdict | Detectors in dev | Detectors in packaged | Regions | Explanation |',
      '| ---- | ----- | ------- | ---------------- | --------------------- | ------- | ----------- |',
    );
    const names = [...new Set([...devSteps.keys(), ...packagedSteps.keys()])].sort();
    for (const name of names) {
      const a = devSteps.get(name);
      const b = packagedSteps.get(name);
      const verdict = verdicts.get(name);
      const text = verdict ? measure(verdict.text) : a ? 'only in dev' : 'only in packaged';
      const flag = unsettled(a, b, ['dev', 'packaged']);
      if (flag && verdict) counts.notSettled++;
      let found = { regions: '', explanation: 'to explain' };
      if (!verdict) counts.onlyOne++;
      else if (verdict.same && !(hasCanvas(a, b) && explain(dev, a!, packaged, b!).rects.length > 0)) {
        counts.same++;
        found = { regions: '', explanation: '' };
      } else {
        // the run-to-run regions are those of dev-en against its repeat; in es the same step is the nearest evidence there is
        const classed = explain(dev, a!, packaged, b!, crops, repeatRects.get(name));
        counts[classed.kind === 'to explain' ? 'toExplain' : classed.kind]++;
        found = classed;
      }
      lines.push(
        `| ${name} | ${cell((a ?? b)!.label)} | ${cell(text)} | ${cell(records(a?.defects))} | ${cell(records(b?.defects))} | ` +
          `${cell(found.regions)} | ${cell(flagged(flag, found.explanation))} |`,
      );
    }
    sheets.push(...writeSheets(cropsOut, locale, `Crops: dev-${locale} against packaged-${locale}`, crops.items));
    lines.push(
      '',
      `${same.length} same, ${changed.length} differ, ${onlyBefore.length} only in dev, ${onlyAfter.length} only in packaged`,
      '',
    );
  }
  if (hasRepeat)
    lines.push(
      '## Run to run: dev-en against dev-en-repeat',
      '',
      'The same build captured twice on the development host: what differs here is live content or run-to-run nondeterminism,',
      'listed with its causes, not masked.',
      '',
      '| Step | Verdict | Regions | Class |',
      '| ---- | ------- | ------- | ----- |',
      ...repeatRows,
      '',
      `${repeatRows.filter((row) => !row.includes('| same |')).length} of ${repeatRows.length} steps differ between two development runs`,
      '',
    );
  writeIndex(cropsOut, 'Crops of every changed region', sheets);
  const all = readdirSync(folder)
    .filter((run) => existsSync(join(folder, run, 'manifest.json')))
    .flatMap((run) => manifestOf(join(folder, run)).captures);
  const { seen, missing } = coverage(all);
  const journeys = [...new Set(all.map((record) => record.journey))].sort();
  lines.push(
    '## Coverage of the seven surfaces',
    '',
    `Journeys captured: ${journeys.join(', ') || 'none'} (the four of the owner's rule are 1, 3, 4 and 5).`,
    '',
    '| Surface | Steps that show it |',
    '| ------- | ------------------ |',
    ...SURFACES.map((surface) => `| ${surface} | ${seen[surface].join(', ') || 'MISSING'} |`),
    '',
    missing.length === 0 ? 'Every surface is shown at least once.' : `Missing: ${missing.join(', ')}.`,
    '',
  );
  writeFileSync(report, lines.join('\n'));
  return { ...counts, notRun };
}

if (import.meta.main) {
  const folder = Bun.argv[2];
  if (!folder) throw new Error('usage: bun run capture:journeys-report <folder with dev-en, packaged-en, dev-es, packaged-es>');
  const result = journeysReport(resolve(folder));
  console.log(
    `${result.same} same, ${result.live} live, ${result.antialias} antialias, ${result.rasterization} rasterization, ` +
      `${result.shift} shift, ${result.layout} layout, ${result.scrollbar} scrollbar, ${result.presence} presence, ` +
      `${result.state} state, ${result.text} text, ${result.toExplain} to explain, ` +
      `${result.onlyOne} in one run only, ${result.notSettled} not settled` +
      `${result.notRun.length > 0 ? `; not captured: ${result.notRun.join(', ')}` : ''}; ${join(resolve(folder), 'differences.md')}`,
  );
}
