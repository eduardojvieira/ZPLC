/**
 * How far the diagram editors zoom, how they fit a diagram in the view and how they open one (UX-033, SU-27).
 *
 * The range was 50% to 150%, which could not show a chart of a hundred blocks (it needs about 25%) and could not read
 * the pins of a small block on a large screen. It is 10% to 400%: at 10% a diagram nine times wider than the window is
 * still whole on the screen, and at 400% a pin is as large as a button. Fitting never zooms in past 100%, so a diagram
 * of two blocks is not blown up to the size of the window; the same options serve the fit button of the canvas and the
 * key of the table, so they cannot disagree.
 */

import { getViewportForBounds, type Rect, type Viewport } from '@xyflow/react';

export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 4;

/** A diagram is never opened smaller than this: its texts are still read. A larger diagram opens at its beginning. */
export const OPENING_ZOOM_MIN = 0.75;

/**
 * The minimap sits in the bottom-right corner of the canvas (200x150 and its margin). A fit keeps this much room under the
 * diagram, so that the minimap never covers the end of a comment or a block of the fitted diagram.
 */
export const MINIMAP_RESERVE_PX = 170;

/** The minimap helps to find the way in a large diagram; over a small one, or in a narrow editor, it only covers it. */
export const minimapShown = (nodes: number, canvasWidth: number): boolean => nodes > 12 && canvasWidth >= 640;

/** The left margin clears the zoom buttons. The actions of a step are drawn at its right, outside the size the canvas measures. */
export const fitOptions = (minimap: boolean, actions = false) => ({
  padding: {
    top: actions ? '64px' : '24px', // the mark of a running chart is at the top
    left: '56px',
    right: actions ? '200px' : '24px',
    bottom: minimap ? (`${MINIMAP_RESERVE_PX}px` as const) : '48px',
  } as const,
  minZoom: ZOOM_MIN,
  maxZoom: 1,
});

/** Where a diagram opens: whole when it can be read whole, or at its top left corner at the smallest zoom that is still read. */
export function openingViewport(bounds: Rect, width: number, height: number, options: ReturnType<typeof fitOptions>): Viewport {
  const { padding } = options;
  const whole = getViewportForBounds(bounds, width, height, options.minZoom, options.maxZoom, padding);
  if (whole.zoom >= OPENING_ZOOM_MIN) return whole;
  const zoom = OPENING_ZOOM_MIN;
  const start = (origin: number, size: number, room: number, before: number, after: number): number => {
    const spare = room - before - after - size * zoom;
    return before + Math.max(spare, 0) / 2 - origin * zoom;
  };
  return {
    x: start(bounds.x, bounds.width, width, parseInt(padding.left), parseInt(padding.right)),
    y: start(bounds.y, bounds.height, height, parseInt(padding.top), parseInt(padding.bottom)),
    zoom,
  };
}
