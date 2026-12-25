import { BaseEdge, type EdgeProps } from '@xyflow/react';

/** From an element to the end of its wire: the canvas ends a wire at the outer side of the handle, which is 12 px and drawn outside. */
const HANDLE = 12;

/**
 * IEC SFC uses a vertical spine. A returning transition is deliberately routed
 * through one left-side lane so it never crosses the action/guard annotations.
 */
export default function SFCEdge({ id, sourceX, sourceY, targetX, targetY, markerEnd, style }: EdgeProps) {
  // the room between the two elements: under two handles, the ends of the wire have passed each other and it is still no return,
  // nor is it when the elements touch or overlap a little, as in a chart with its elements 50 px apart
  const gap = targetY + HANDLE - (sourceY - HANDLE);
  const returning = gap < -2 * HANDLE;
  const aligned = Math.abs(sourceX - targetX) < 1;
  const laneX = Math.min(sourceX, targetX) - 80;
  // a close pair is joined from element to element, and turns half way when there is no room for the usual turn
  const close = gap < 2 * HANDLE + 16;
  const from = close ? sourceY - HANDLE : sourceY;
  const to = close ? targetY + HANDLE : targetY;
  const turn = close ? (from + to) / 2 : sourceY + 16;
  const path = returning
    ? `M ${sourceX},${sourceY} L ${laneX},${sourceY} L ${laneX},${targetY - 16} L ${targetX},${targetY - 16} L ${targetX},${targetY}`
    : aligned
      ? `M ${sourceX},${from} L ${targetX},${to}`
      : `M ${sourceX},${from} L ${sourceX},${turn} L ${targetX},${turn} L ${targetX},${to}`;

  return (
    <BaseEdge
      id={id}
      path={path}
      markerEnd={returning ? markerEnd : undefined}
      style={style}
      className={`sfc-edge-path ${returning ? 'sfc-edge-return' : 'sfc-edge-forward'}`}
      data-sfc-return-lane={returning ? String(laneX) : undefined}
    />
  );
}
