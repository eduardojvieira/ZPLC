/** LNG-012: a wire is straight when its target is below its source, however close, and only a real return takes the lane at the left. */
import { expect, it } from 'bun:test';
import { Position, type EdgeProps } from '@xyflow/react';
import { renderToStaticMarkup } from 'react-dom/server';
import SFCEdge from './SFCEdge';

/** How far the canvas puts the end of a wire from its element: the outer side of the handle. */
const HANDLE = 12;
/** The points of the wire between the bottom of one element and the top of the next one, `gap` px below it. */
function wire(gap: number, targetX = 0): { points: number[][]; returns: boolean } {
  const props = {
    id: 'w',
    sourceX: 0,
    sourceY: 500 + HANDLE,
    targetX,
    targetY: 500 + gap - HANDLE,
    sourcePosition: Position.Bottom,
    targetPosition: Position.Top,
  } as EdgeProps;
  const markup = renderToStaticMarkup(
    <svg>
      <SFCEdge {...props} />
    </svg>,
  );
  const [, path] = /<path[^>]* d="([^"]*)"/.exec(markup)!;
  return {
    points: [...path!.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)]),
    returns: /return-lane/.test(markup),
  };
}

it('goes straight down to a step up to 100 px below its transition, or that it touches', () => {
  for (const gap of [-6, 0, 1, 10, 20, 23, 24, 25, 44, 100]) {
    const { points, returns } = wire(gap);
    expect({ gap, returns, columns: new Set(points.map(([x]) => x)).size }).toEqual({ gap, returns: false, columns: 1 });
  }
});

it('turns between the two elements when the target is close and to one side', () => {
  for (const gap of [0, 10, 20, 30, 44, 100]) {
    const { points, returns } = wire(gap, 260);
    expect(returns).toBe(false);
    const turn = points[1]![1]!;
    expect({ gap, between: turn >= 500 && turn <= 500 + gap }).toEqual({ gap, between: true });
  }
});

it('keeps the way of a real return: down, left, up and into the target from above', () => {
  const { points, returns } = wire(-300);
  expect(returns).toBe(true);
  expect(points).toEqual([
    [0, 500],
    [0, 512],
    [-80, 512],
    [-80, 184],
    [0, 184],
    [0, 200],
  ]);
});

it('goes from element to element, so that no line of the chart is cut: the handles between them are not drawn', () => {
  for (const targetX of [0, 260])
    for (const gap of [0, 10, 23, 40, 44, 64, 100, 300, -300]) {
      const { points } = wire(gap, targetX);
      expect({ gap, targetX, from: points[0], to: points.at(-1) }).toEqual({ gap, targetX, from: [0, 500], to: [targetX, 500 + gap] });
    }
});
