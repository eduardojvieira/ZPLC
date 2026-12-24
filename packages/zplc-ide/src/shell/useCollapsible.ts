import { useCallback, useEffect, useRef } from 'react';
import type { usePanelCallbackRef } from 'react-resizable-panels';
import { onLayoutSizesReset } from '../utils/layoutStorage';

/**
 * Keeps a collapsible panel and the visibility flag that stands for it the same, whichever one the user changed. A panel is shown
 * again at the width it had when it was hidden, or at the default 280 px if it never had one, or after Reset layout (SHL-015). The
 * width is kept here, not left to the library: it reopens at the size it remembers from a collapse, but forgets that size when the
 * panel registers again (its `defaultSize` follows the flag), and then reopens at minSize (UXV F-076). What it returns gives the panel that
 * width again, for a panel shown before the window was measured.
 */
export function useCollapsible(panel: ReturnType<typeof usePanelCallbackRef>[0], visible: boolean): () => void {
  const width = useRef<number | null>(null);
  useEffect(
    () =>
      onLayoutSizesReset(() => {
        width.current = null;
      }),
    [],
  );
  useEffect(() => {
    if (!panel) return;
    if (visible && panel.isCollapsed()) {
      panel.expand();
      panel.resize(`${width.current ?? 280}px`);
    }
    if (!visible && !panel.isCollapsed()) {
      // a window not laid out yet reports 0: that is no width to come back to
      const shown = panel.getSize().inPixels;
      if (shown > 0) width.current = shown;
      panel.collapse();
    }
  }, [panel, visible]);
  return useCallback(() => {
    if (panel && !panel.isCollapsed()) panel.resize(`${width.current ?? 280}px`);
  }, [panel]);
}
