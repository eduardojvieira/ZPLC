import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterAll, expect, setDefaultTimeout, test } from 'bun:test';
import { browserApp, closeBrowserApp, type BrowserApp } from '../../test/browser';

// LNG-012: in a bundled chart nothing is drawn on top of something else, or a condition or its priority cannot be read.
setDefaultTimeout(600_000);
afterAll(closeBrowserApp);

const PROJECTS = join(import.meta.dir, '..', '..', '..', 'projects');
const CHARTS = readdirSync(PROJECTS, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.sfc.json'))
  .sort();

interface Part {
  element: string;
  part: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** What the canvas draws of each step and transition, in the units of the chart: its box or bar, its actions or condition, its comment. */
const partsOf = (app: BrowserApp): Promise<Part[]> =>
  app.eval(`(() => {
    const parts = { box: '.sfc-step-box', actions: '[data-sfc-actions]', bar: '.sfc-transition-node > .absolute > .relative',
      condition: '[data-sfc-guard]', comment: '.sfc-step-node > .italic, [data-sfc-transition-comment]' };
    return [...document.querySelectorAll('.react-flow__node')].flatMap((node) => {
      const at = node.getBoundingClientRect();
      const zoom = at.width / node.offsetWidth;
      const place = new DOMMatrix(getComputedStyle(node).transform);
      return Object.entries(parts).flatMap(([part, selector]) => [...node.querySelectorAll(selector)].map((shape) => {
        const { left, top, right, bottom } = shape.getBoundingClientRect();
        const x = (value) => Math.round(place.e + (value - at.left) / zoom);
        const y = (value) => Math.round(place.f + (value - at.top) / zoom);
        return { element: node.dataset.id, part, left: x(left), top: y(top), right: x(right), bottom: y(bottom) };
      }));
    });
  })()`);

/** The pairs of elements that are drawn on top of each other; two that only touch are not. */
const overlaps = (parts: Part[]): string[] =>
  parts.flatMap((one, index) =>
    parts
      .slice(index + 1)
      .filter(
        (other) =>
          other.element !== one.element &&
          Math.min(one.right, other.right) - Math.max(one.left, other.left) > 1 &&
          Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > 1,
      )
      .map((other) => `${one.element} (${one.part}) and ${other.element} (${other.part})`),
  );

test('no two elements of a bundled chart are drawn on top of each other', async () => {
  const app = await browserApp();
  const found: string[] = [];
  for (const chart of CHARTS) {
    const content = readFileSync(join(PROJECTS, chart), 'utf8');
    const { steps, transitions } = JSON.parse(content) as { steps: unknown[]; transitions: unknown[] };
    await app.open({ name: basename(chart), language: 'SFC', content });
    await app.until(
      `the elements of ${chart}`,
      `document.querySelectorAll('.sfc-step-box').length === ${steps.length} && ` +
        `document.querySelectorAll('[data-sfc-guard]').length === ${transitions.length} && document.fonts.status === 'loaded'`,
    );
    const parts = await partsOf(app);
    expect(parts.length).toBeGreaterThanOrEqual(steps.length + 2 * transitions.length);
    found.push(...overlaps(parts).map((pair) => `${chart}: ${pair}`));
  }
  expect(CHARTS.length).toBeGreaterThan(0);
  expect(found).toEqual([]);
});
