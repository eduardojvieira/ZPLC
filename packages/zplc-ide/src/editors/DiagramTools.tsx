/** The buttons and the map of the canvas of the function block and of the chart editor, and how it opens a diagram (SU-27). */

import { useEffect, useRef } from 'react';
import { Controls, MiniMap, useNodesInitialized, useReactFlow, useStore, type Node } from '@xyflow/react';
import { useBringIntoView, useFitOptions } from './canvasView';
import { minimapShown, openingViewport } from './viewBounds';

const PANEL = '!bg-[var(--color-surface-800)] !border-[var(--color-surface-600)] !rounded-lg';

interface DiagramToolsProps {
  readOnly: boolean;
  nodeColor: string | ((node: Node) => string);
  /** The nodes draw something at their right that the canvas does not measure (the actions of a step). */
  actions?: boolean;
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

  // a panel that opens takes room from the canvas: the element it is about stays in view, at the zoom the person has
  const size = useRef({ width, height });
  useEffect(() => {
    const before = size.current;
    size.current = { width, height };
    if (!opened.current || (before.width === width && before.height === height)) return;
    const [chosen, ...others] = getNodes().filter((node) => node.selected);
    if (chosen && others.length === 0) bringIntoView(chosen.id, before);
  }, [bringIntoView, getNodes, height, width]);

  return (
    <>
      <Controls className={PANEL} showZoom showFitView showInteractive={!readOnly} fitViewOptions={options} />
      {minimap && <MiniMap className={PANEL} nodeColor={nodeColor} maskColor="color-mix(in srgb, var(--visual-canvas) 70%, transparent)" />}
    </>
  );
}
