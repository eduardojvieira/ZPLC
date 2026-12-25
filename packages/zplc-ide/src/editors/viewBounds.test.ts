// UX-033: the zoom range reaches both a large diagram and a single pin, and fitting never blows a small diagram up.
import { describe, expect, it } from 'bun:test';
import { getViewportForBounds } from '@xyflow/react';
import { fitOptions, minimapShown, MINIMAP_RESERVE_PX, OPENING_ZOOM_MIN, openingViewport, ZOOM_MAX, ZOOM_MIN } from './viewBounds';

describe('UX-033 the zoom range of the diagram editors', () => {
  it('is wider than the 50% to 150% it had, at both ends', () => {
    expect(ZOOM_MIN).toBeLessThanOrEqual(0.1);
    expect(ZOOM_MAX).toBeGreaterThanOrEqual(4);
  });

  it('lets a fit reach the smallest zoom, and never enlarges a small diagram beyond its natural size', () => {
    expect(fitOptions(false).minZoom).toBe(ZOOM_MIN);
    expect(fitOptions(false).maxZoom).toBeLessThanOrEqual(1);
  });

  it('UX-033 fits a diagram above the minimap of the canvas, whatever its height', () => {
    const { padding, minZoom, maxZoom } = fitOptions(true);
    for (const height of [300, 800, 2000]) {
      const bounds = { x: 0, y: 0, width: 400, height };
      const view = getViewportForBounds(bounds, 1000, 600, minZoom, maxZoom, padding);
      expect(view.y + height * view.zoom).toBeLessThanOrEqual(600 - MINIMAP_RESERVE_PX + 1);
    }
  });
});

describe('SU-27 a diagram opens where it is read', () => {
  it('has the minimap only for a large diagram in a wide editor', () => {
    expect(minimapShown(4, 1000)).toBe(false);
    expect(minimapShown(40, 500)).toBe(false);
    expect(minimapShown(40, 1000)).toBe(true);
  });

  it('opens a small chart at a size that is read, from its first step', () => {
    // the chart of blinky_sfc: two steps and two transitions, one below the other, in an editor of a laptop
    const view = openingViewport({ x: 200, y: 60, width: 120, height: 440 }, 700, 480, fitOptions(false, true));
    expect(view.zoom).toBeGreaterThanOrEqual(OPENING_ZOOM_MIN);
    expect(view.y + 60 * view.zoom).toBeGreaterThanOrEqual(0);
  });

  it('opens a large diagram at its top left corner instead of making it unreadable', () => {
    const bounds = { x: -300, y: 100, width: 4000, height: 3000 };
    const view = openingViewport(bounds, 800, 500, fitOptions(true));
    expect(view.zoom).toBe(OPENING_ZOOM_MIN);
    expect(view.x + bounds.x * view.zoom).toBe(56);
    expect(view.y + bounds.y * view.zoom).toBe(24);
  });
});
