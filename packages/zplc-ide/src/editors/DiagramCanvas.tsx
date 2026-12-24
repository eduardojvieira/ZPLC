/** What the canvas of the function block and of the chart editor share around the diagram: how it opens, its buttons and its words. */

import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Controls,
  MiniMap,
  useNodesInitialized,
  useReactFlow,
  useStore,
  useStoreApi,
  type AriaLabelConfig,
  type Edge,
  type Node,
} from '@xyflow/react';
import { t, useT } from '../i18n';
import { animationMs } from '../theme/motion';
import { fitOptions, minimapShown, openingViewport } from './viewBounds';

const PANEL = '!bg-[var(--color-surface-800)] !border-[var(--color-surface-600)] !rounded-lg';

interface DiagramToolsProps {
  readOnly: boolean;
  nodeColor: string | ((node: Node) => string);
  /** The nodes draw something at their right that the canvas does not measure (the actions of a step). */
  actions?: boolean;
}

/** The fit of the canvas as it is now: with the minimap, the fitted diagram stays above it. */
export function useFitOptions(actions = false): ReturnType<typeof fitOptions> {
  const minimap = useStore((state) => minimapShown(state.nodes.length, state.width));
  return useMemo(() => fitOptions(minimap, actions), [minimap, actions]);
}

/** Moves the view, at the zoom it has, when the element is not whole in it: an element that was just added is seen (SU-27). */
export function useBringIntoView(): (id: string) => void {
  const { getNodesBounds, getViewport, setCenter } = useReactFlow();
  const store = useStoreApi();
  return useCallback(
    (id) => {
      const { width, height, nodeLookup } = store.getState();
      const node = nodeLookup.get(id);
      if (!node?.measured.width || width === 0) return;
      const bounds = getNodesBounds([id]);
      const { x, y, zoom } = getViewport();
      const left = bounds.x * zoom + x;
      const top = bounds.y * zoom + y;
      if (left >= 0 && top >= 0 && left + bounds.width * zoom <= width && top + bounds.height * zoom <= height) return;
      void setCenter(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, { zoom, duration: animationMs(200) });
    },
    [getNodesBounds, getViewport, setCenter, store],
  );
}

export function DiagramTools({ readOnly, nodeColor, actions = false }: DiagramToolsProps) {
  const minimap = useStore((state) => minimapShown(state.nodes.length, state.width));
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);
  const measured = useNodesInitialized();
  const options = useFitOptions(actions);
  const { getNodes, getNodesBounds, setViewport } = useReactFlow();
  const bringIntoView = useBringIntoView();
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !measured || width === 0 || height === 0) return;
    opened.current = true;
    const nodes = getNodes();
    // a diagram that is opened at an element (a problem, a search result) shows that element
    const asked = nodes.find((node) => node.selected);
    void setViewport(openingViewport(getNodesBounds(nodes), width, height, options)).then(() => asked && bringIntoView(asked.id));
  }, [bringIntoView, getNodes, getNodesBounds, height, measured, options, setViewport, width]);

  return (
    <>
      <Controls className={PANEL} showZoom showFitView showInteractive={!readOnly} fitViewOptions={options} />
      {minimap && <MiniMap className={PANEL} nodeColor={nodeColor} maskColor="color-mix(in srgb, var(--visual-canvas) 70%, transparent)" />}
    </>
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
