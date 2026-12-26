import { BaseEdge, type EdgeProps } from '@xyflow/react';

/**
 * From an element to where the canvas ends its wire: the outer side of the handle, which is 12 px, drawn outside the element, and shown
 * only under the pointer or when selected. The wire goes on to the element, or the line of the chart is cut at each one.
 */
const HANDLE = 12;

/**
 * IEC SFC uses a vertical spine. A returning transition is deliberately routed
 * through one left-side lane so it never crosses the action/guard annotations.
 */
export default function SFCEdge({ id, sourceX, sourceY, targetX, targetY, markerEnd, style }: EdgeProps) {
  const from = sourceY - HANDLE;
  const to = targetY + HANDLE;
  // the room between the two elements: it is no return when they touch or overlap a little, as in a chart with them 50 px apart
  const gap = to - from;
  const returning = gap < -2 * HANDLE;
  const aligned = Math.abs(sourceX - targetX) < 1;
  const laneX = Math.min(sourceX, targetX) - 80;
  // a close pair turns half way, when there is no room for the usual turn
  const turn = gap < 2 * HANDLE + 16 ? (from + to) / 2 : sourceY + 16;
  // a return joins the line under the transition that is 20 px over its step, not inside it, with room for the arrow
  const lane = to - 16;
  const path = returning
    ? `M ${sourceX},${from} L ${sourceX},${sourceY} L ${laneX},${sourceY} L ${laneX},${lane} L ${targetX},${lane} L ${targetX},${to}`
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
