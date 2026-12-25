/** What the canvas of the function block and of the chart editor share: its fit, what comes into view, and its words. */

import { useCallback, useMemo, useRef } from 'react';
import { useReactFlow, useStore, useStoreApi, useUpdateNodeInternals, type AriaLabelConfig, type Edge, type Node } from '@xyflow/react';
import { t, useT } from '../i18n';
import { animationMs } from '../theme/motion';
import { fitOptions, minimapShown } from './viewBounds';

/** The fit of the canvas as it is now: with the minimap, the fitted diagram stays above it. */
export function useFitOptions(actions = false): ReturnType<typeof fitOptions> {
  const minimap = useStore((state) => minimapShown(state.nodes.length, state.width));
  return useMemo(() => fitOptions(minimap, actions), [minimap, actions]);
}

/**
 * Moves the view, at the zoom it has, when the element is not whole in it: an element that was just added is seen (SU-27). With `before`,
 * the size that the canvas had until now, it is for the chosen element when a panel takes room: one that had no part in view is left
 * where the person has it, and the view moves at once, with the panel.
 */
export function useBringIntoView(): (id: string, before?: { width: number; height: number }) => void {
  const { getNodesBounds, getViewport, setCenter } = useReactFlow();
  const store = useStoreApi();
  return useCallback(
    (id, before) => {
      const { width, height, nodeLookup } = store.getState();
      const node = nodeLookup.get(id);
      if (!node?.measured.width || width === 0) return;
      const bounds = getNodesBounds([id]);
      const { x, y, zoom } = getViewport();
      const left = bounds.x * zoom + x;
      const top = bounds.y * zoom + y;
      const right = left + bounds.width * zoom;
      const bottom = top + bounds.height * zoom;
      if (left >= 0 && top >= 0 && right <= width && bottom <= height) return;
      if (before && (right <= 0 || bottom <= 0 || left >= before.width || top >= before.height)) return;
      void setCenter(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, { zoom, duration: before ? 0 : animationMs(200) });
    },
    [getNodesBounds, getViewport, setCenter, store],
  );
}

/** The names React Flow gives to its own buttons and descriptions, in the language of the interface (WS-04). */
export function useCanvasWords(): Partial<AriaLabelConfig> {
  const { t } = useT();
  return useMemo(
    () => ({
      'controls.ariaLabel': t('canvas.controls'),
      'controls.zoomIn.ariaLabel': t('canvas.zoomIn'),
      'controls.zoomOut.ariaLabel': t('canvas.zoomOut'),
      'controls.fitView.ariaLabel': t('canvas.fitView'),
      'controls.interactive.ariaLabel': t('canvas.lock'),
      'minimap.ariaLabel': t('canvas.minimap'),
      'handle.ariaLabel': t('canvas.pin'),
      'node.a11yDescription.default': t('canvas.nodeHelp'),
      'node.a11yDescription.keyboardDisabled': t('canvas.nodeHelp'),
      'edge.a11yDescription.default': t('canvas.wireHelp'),
    }),
    [t],
  );
}

/**
 * Gives the nodes that are made again from the document the size that the canvas measured of the ones it draws. React Flow hides a node
 * with no size, and draws none of its wires, until it measures it: every edit would blank the canvas for a frame, and the node that is
 * hidden loses the focus, so that the next key of a person who types fast goes to the page and is lost. React Flow measures by itself a
 * node whose size changes; of one whose pins change, the place of each pin is read again here.
 */
export function useKeepMeasured(): (next: Node[], drawn: readonly Node[]) => Node[] {
  const readPinsAgain = useUpdateNodeInternals();
  const pinsOf = useRef(new Map<string, string>());
  return useCallback(
    (next, drawn) => {
      const pins = new Map(next.map(({ id, data }) => [id, JSON.stringify([data.type, data.inputs, data.outputs])]));
      const changed = [...pins].flatMap(([id, now]) => ((pinsOf.current.get(id) ?? now) === now ? [] : [id]));
      pinsOf.current = pins;
      if (changed.length > 0) readPinsAgain(changed);
      const sizes = new Map(drawn.map(({ id, measured }) => [id, measured]));
      return next.map((node) => ({ ...node, measured: sizes.get(node.id) }));
    },
    [readPinsAgain],
  );
}

/** The wires with a name a screen reader can say: what they join, not the ids of the file (WS-04). */
export function namedWires(edges: Edge[], nodes: readonly Node[], title: (node: Node) => string): Edge[] {
  const names = new Map(nodes.map((node) => [node.id, title(node)]));
  const end = (id: string, pin: string | null | undefined) =>
    pin && pin !== 'in' && pin !== 'out' ? `${names.get(id) ?? id}.${pin}` : (names.get(id) ?? id);
  return edges.map((edge) => ({
    ...edge,
    ariaLabel: t('canvas.wire', { from: end(edge.source, edge.sourceHandle), to: end(edge.target, edge.targetHandle) }),
  }));
}
