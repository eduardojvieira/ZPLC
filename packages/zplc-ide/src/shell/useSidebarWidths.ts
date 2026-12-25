import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { Layout, usePanelCallbackRef } from 'react-resizable-panels';
import { onLayoutSizesReset, readSidebarWidths, writeSidebarWidths, type SidebarWidths } from '../utils/layoutStorage';

type Sidebar = keyof SidebarWidths;
type Panel = ReturnType<typeof usePanelCallbackRef>[0];
const SIDEBARS: readonly Sidebar[] = ['primary', 'secondary'];
export const SIDEBAR_DEFAULT_WIDTH = 280;
/** The element of the group that holds the sidebars and the editor: the first one in the frame of the shell. */
const groupOf = (frame: HTMLElement | null): HTMLElement | null => frame?.querySelector<HTMLElement>('[data-group]') ?? null;

/**
 * Keeps the two sidebars at the widths the person chose (UX-017, UX-023), and each panel the same as the flag that says whether it is
 * shown, whichever one the person changed.
 *
 * Only the person changes a chosen width: by dragging a separator or with its keys. A window that shrinks may squeeze a sidebar, and
 * the library forgets the width of a panel that registers again (its `defaultSize` follows the flag, UXV F-076), so the chosen widths
 * are kept here, in pixels, and given back after each change of the window or of what is shown.
 */
export function useSidebarWidths(
  primary: Panel,
  primaryVisible: boolean,
  secondary: Panel,
  secondaryVisible: boolean,
): {
  /** The element that holds the group of the sidebars and the editor. */
  frame: RefObject<HTMLDivElement | null>;
  /** The person moved the separator of a sidebar. */
  moved: (sidebar: Sidebar) => void;
  onLayoutChanged: (layout: Layout, meta: { isUserInteraction: boolean }) => void;
} {
  const frame = useRef<HTMLDivElement>(null);
  const chosen = useRef<SidebarWidths | null>(null);
  const shares = useRef<Layout>({});
  const panels = useRef({ primary: null as Panel, secondary: null as Panel });

  /** The visible sidebars at their chosen widths, or at the default one; the library keeps the editor its minimum. */
  const restore = useCallback(() => {
    const group = groupOf(frame.current)?.offsetWidth ?? 0;
    // a window that is hidden or not laid out yet has no width to give a sidebar a part of: this runs again when it has one
    if (frame.current && group === 0) return;
    chosen.current ??= readSidebarWidths(group);
    for (const id of SIDEBARS) {
      const panel = panels.current[id];
      const width = chosen.current?.[id] ?? SIDEBAR_DEFAULT_WIDTH;
      if (panel && !panel.isCollapsed() && Math.abs(panel.getSize().inPixels - width) > 1) panel.resize(`${width}px`);
    }
  }, []);

  useEffect(
    () =>
      onLayoutSizesReset(() => {
        chosen.current = {};
      }),
    [],
  );

  useEffect(() => {
    const first = panels.current.primary === null && panels.current.secondary === null;
    panels.current = { primary, secondary };
    const flags = [
      [primary, primaryVisible],
      [secondary, secondaryVisible],
    ] as const;
    const hide = flags.filter(([panel, visible]) => panel && !visible && !panel.isCollapsed());
    const show = flags.filter(([panel, visible]) => panel && visible && panel.isCollapsed());
    // what hides goes first, so that it does not squeeze what shows
    for (const [panel] of hide) panel!.collapse();
    for (const [panel] of show) panel!.expand();
    // a flag that follows a panel the person is dragging open or closed needs nothing: a width given back here would fight the drag
    if (first || hide.length + show.length > 0) restore();
  }, [primary, primaryVisible, secondary, secondaryVisible, restore]);

  // The library lays the group out when its own observer sees the new width; the widths are given back in the frame after that.
  useEffect(() => {
    const element = groupOf(frame.current);
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    let width = element.offsetWidth;
    let pending = 0;
    const observer = new ResizeObserver(() => {
      if (element.offsetWidth === width) return;
      width = element.offsetWidth;
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(restore);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(pending);
    };
  }, [restore]);

  const moved = useCallback((sidebar: Sidebar) => {
    // after the panel has its new width on screen
    window.setTimeout(() => {
      const panel = panels.current[sidebar];
      const width = panel && !panel.isCollapsed() ? Math.round(panel.getSize().inPixels) : 0;
      if (width === 0) return; // closed with its separator: the width to come back to is the one before
      chosen.current = { ...chosen.current, [sidebar]: width };
      writeSidebarWidths(chosen.current);
    }, 0);
  }, []);

  const onLayoutChanged = useCallback(
    (layout: Layout, meta: { isUserInteraction: boolean }) => {
      const before = shares.current;
      shares.current = layout;
      if (!meta.isUserInteraction) return;
      for (const id of SIDEBARS) if (Math.abs((layout[id] ?? 0) - (before[id] ?? 0)) > 0.05) moved(id);
    },
    [moved],
  );

  return { frame, moved, onLayoutChanged };
}
