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
      axis: '.sfc-transition-axis', condition: '[data-sfc-guard]', comment: '.sfc-step-node > .italic, [data-sfc-transition-comment]' };
    return [...document.querySelectorAll('.react-flow__node')].flatMap((node) => {
      const at = node.getBoundingClientRect();
      const zoom = at.width / node.offsetWidth;
      const place = new DOMMatrix(getComputedStyle(node).transform);
      return Object.entries(parts).flatMap(([part, selector]) => [...node.querySelectorAll(selector)].map((shape) => {
        const { left, top, right, bottom } = shape.getBoundingClientRect();
        const x = (value) => place.e + (value - at.left) / zoom;
        const y = (value) => place.f + (value - at.top) / zoom;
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

interface Wire {
  id: string;
  points: Array<{ x: number; y: number }>;
}

const wiresOf = (app: BrowserApp): Promise<Wire[]> =>
  app.eval(`[...document.querySelectorAll('.react-flow__edge')].map((edge) => ({ id: edge.dataset.id,
    points: [...edge.querySelector('.sfc-edge-path').getAttribute('d').matchAll(/(-?[\\d.]+),(-?[\\d.]+)/g)]
      .map(([, x, y]) => ({ x: Number(x), y: Number(y) })) }))`);

/** The ends of the wires that leave a gap, or a step to one side, before the line or the box that they join. */
const cutEnds = (wires: Wire[], parts: Part[]): string[] => {
  const drawn = parts.filter(({ part }) => part === 'box' || part === 'axis');
  return wires.flatMap(({ id, points }) =>
    [points[0]!, points.at(-1)!].flatMap((end, last) =>
      drawn.some(
        (shape) => Math.abs(end.y - (last ? shape.top : shape.bottom)) <= 0.5 && Math.abs(end.x - (shape.left + shape.right) / 2) <= 0.5,
      )
        ? []
        : [`the wire ${id} is cut at its ${last ? 'end' : 'start'}`],
    ),
  );
};

/** The wires that run through something. */
const runsThrough = (wires: Wire[], parts: Part[]): string[] =>
  wires.flatMap(({ id, points }) =>
    parts
      .filter((shape) =>
        points.slice(1).some((to, index) => {
          const from = points[index]!;
          return (
            Math.max(from.x, to.x) > shape.left + 0.5 &&
            Math.min(from.x, to.x) < shape.right - 0.5 &&
            Math.max(from.y, to.y) > shape.top + 0.5 &&
            Math.min(from.y, to.y) < shape.bottom - 0.5
          );
        }),
      )
      .map(({ element, part }) => `the wire ${id} and ${element} (${part})`),
  );

interface Transition {
  fromStep?: string;
  fromSteps?: string[];
  toStep?: string;
  toSteps?: string[];
}

test('no two elements of a bundled chart are drawn on top of each other, no wire runs through one, and none is cut', async () => {
  const app = await browserApp();
  const found: string[] = [];
  for (const chart of CHARTS) {
    const content = readFileSync(join(PROJECTS, chart), 'utf8');
    const { steps, transitions } = JSON.parse(content) as { steps: unknown[]; transitions: Transition[] };
    const wireCount = transitions.reduce((total, transition) => {
      const from = transition.fromSteps ?? (transition.fromStep ? [transition.fromStep] : []);
      const to = transition.toSteps ?? (transition.toStep ? [transition.toStep] : []);
      return total + from.length + to.length;
    }, 0);
    await app.open({ name: basename(chart), language: 'SFC', content });
    // React Flow draws a wire only after it has measured both ends of it.
    await app.until(
      `the elements of ${chart}`,
      `document.querySelectorAll('.sfc-step-box').length === ${steps.length} && ` +
        `document.querySelectorAll('[data-sfc-guard]').length === ${transitions.length} && ` +
        `document.querySelectorAll('.react-flow__edge .sfc-edge-path').length === ${wireCount} && ` +
        `document.fonts.status === 'loaded'`,
    );
    const parts = await partsOf(app);
    expect(parts.length).toBeGreaterThanOrEqual(steps.length + 2 * transitions.length);
    const wires = await wiresOf(app);
    expect(wires.length).toBeGreaterThanOrEqual(transitions.length);
    found.push(...[...overlaps(parts), ...runsThrough(wires, parts), ...cutEnds(wires, parts)].map((pair) => `${chart}: ${pair}`));
  }
  expect(CHARTS.length).toBeGreaterThan(0);
  expect(found).toEqual([]);
});
