import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { Layout, usePanelCallbackRef } from 'react-resizable-panels';
import {
  layoutSizesRevision,
  onLayoutSizesReset,
  readSidebarWidths,
  SIDEBAR_MIN_WIDTH,
  writeSidebarWidths,
  type SidebarWidths,
} from '../utils/layoutStorage';
import { COMPACT_MAX_WIDTH } from './shellDensity';

type Sidebar = keyof SidebarWidths;
type Panel = ReturnType<typeof usePanelCallbackRef>[0];
const SIDEBARS: readonly Sidebar[] = ['primary', 'secondary'];
export const SIDEBAR_DEFAULT_WIDTH = 280;
/** The editor never gets narrower than this for a sidebar. */
export const EDITOR_MIN_WIDTH = Math.round(COMPACT_MAX_WIDTH / 3);

/**
 * The widths of the two sidebars in the room there is for both; 0 is a hidden one. When the wanted widths do not fit, the secondary one
 * gives way first and the primary one after it, each down to its minimum, so a window width always gives the same sidebars.
 */
export function fitSidebars(wanted: Record<Sidebar, number>, room: number): Record<Sidebar, number> {
  const shrink = (width: number, left: number): number => (width === 0 ? 0 : Math.min(width, Math.max(SIDEBAR_MIN_WIDTH, left)));
  const secondary = shrink(wanted.secondary, room - wanted.primary);
  return { primary: shrink(wanted.primary, room - secondary), secondary };
}

/** The element of the group that holds the sidebars and the editor: the first one in the frame of the shell. */
const groupOf = (frame: HTMLElement | null): HTMLElement | null => frame?.querySelector<HTMLElement>('[data-group]') ?? null;

/** The width that the panels of the group share: all but its separators. */
const widthForPanels = (group: HTMLElement): number =>
  [...group.querySelectorAll<HTMLElement>(':scope > [data-separator]')].reduce((left, bar) => left - bar.offsetWidth, group.offsetWidth);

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
    const group = groupOf(frame.current);
    const width = group ? widthForPanels(group) : 0;
    // a window that is hidden or not laid out yet has no width to give a sidebar a part of: this runs again when it has one
    if (frame.current && width <= 0) return;
    chosen.current ??= readSidebarWidths(width);
    const wanted = (id: Sidebar): number => {
      const panel = panels.current[id];
      return panel && !panel.isCollapsed() ? (chosen.current?.[id] ?? SIDEBAR_DEFAULT_WIDTH) : 0;
    };
    const fit = fitSidebars(
      { primary: wanted('primary'), secondary: wanted('secondary') },
      // one pixel to spare: the library keeps rounded shares, and at the exact minimum of the editor it takes a pixel from a sidebar
      frame.current ? width - EDITOR_MIN_WIDTH - 1 : Infinity,
    );
    // both fit together, so the second resize takes nothing from the first
    for (const id of SIDEBARS) if (fit[id] > 0) panels.current[id]!.resize(`${fit[id]}px`);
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

  // At once, as the library's own observer does, so that no frame shows a sidebar scaled or squeezed. A resize of a panel lays the group
  // out for its new width first, so it does not matter which of the two observers runs before the other.
  useEffect(() => {
    const element = groupOf(frame.current);
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    let width = element.offsetWidth;
    const observer = new ResizeObserver(() => {
      if (element.offsetWidth === width) return;
      width = element.offsetWidth;
      restore();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [restore]);

  const moved = useCallback((sidebar: Sidebar) => {
    const revision = layoutSizesRevision();
    // after the panel has its new width on screen
    window.setTimeout(() => {
      if (revision !== layoutSizesRevision()) return; // a reset in between cleared the widths to remember
      const panel = panels.current[sidebar];
      const width = panel && !panel.isCollapsed() ? Math.round(panel.getSize().inPixels) : 0;
      if (width === 0) return; // closed with its separator: the width to come back to is the one before
      chosen.current = { ...chosen.current, [sidebar]: width };
      writeSidebarWidths(chosen.current, undefined, revision);
    }, 0);
  }, []);

  const onLayoutChanged = useCallback(
    (layout: Layout, meta: { isUserInteraction: boolean }) => {
      const before = shares.current;
      shares.current = layout;
      if (!meta.isUserInteraction) return;
      const change = (id: Sidebar): number => (layout[id] ?? 0) - (before[id] ?? 0);
      for (const [id, other] of [
        ['primary', 'secondary'],
        ['secondary', 'primary'],
      ] as const) {
        // a sidebar that shrinks while the other grows gives way to it: the person moved the other one
        if (Math.abs(change(id)) > 0.05 && !(change(id) < 0 && change(other) > 0.05)) moved(id);
      }
    },
    [moved],
  );

  return { frame, moved, onLayoutChanged };
}
