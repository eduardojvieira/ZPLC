import { useDefaultLayout, type LayoutStorage } from 'react-resizable-panels';

export const WORKSPACE_LAYOUT_ID = 'zplc-ide-workspace';
/**
 * The sidebars and the editor as shares of the window, as the library stored them before the widths were kept in pixels: read once
 * (`readSidebarWidths`), never written.
 */
export const SHELL_LAYOUT_ID = 'zplc-ide-shell.v1';
/** The widths the person gave the sidebars, in pixels (UX-017): `{ primary, secondary }`, each only when chosen. */
export const SIDEBAR_WIDTHS_KEY = 'zplc-ide-shell.widths';
export type SidebarWidths = Partial<Record<'primary' | 'secondary', number>>;
/** The limits of the two sidebars. */
export const SIDEBAR_MIN_WIDTH = 200;
export const SIDEBAR_MAX_WIDTH = 520;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

/** The library stores a flat `{ panelId: percentage }` object per group; anything else would crash it while rendering. */
function isFlatLayout(raw: string): boolean {
  try {
    const parsed: unknown = JSON.parse(raw);
    return (
      typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed) &&
      Object.values(parsed).every((size) => typeof size === 'number' && Number.isFinite(size))
    );
  } catch {
    return false;
  }
}

/**
 * Storage for react-resizable-panels that never throws: a private window, blocked site data or a full quota
 * leave the layout unremembered instead of breaking the shell, and a corrupt entry reads as "nothing saved".
 * The library itself parses the value without a guard, hence the shape check on read.
 */
export function createLayoutStorage(resolve: () => StorageLike | undefined = () => globalThis.localStorage): LayoutStorage {
  return {
    getItem(key) {
      try {
        const raw = resolve()?.getItem(key) ?? null;
        return raw !== null && isFlatLayout(raw) ? raw : null;
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        resolve()?.setItem(key, value);
      } catch {
        // Not remembered this session.
      }
    },
  };
}

const workspaceStorage = createLayoutStorage();

/** Keeps the editor / lower panel split between sessions; only a user's own resize (pointer or keyboard) is saved. */
export function useWorkspaceLayout() {
  return useDefaultLayout({ id: WORKSPACE_LAYOUT_ID, storage: workspaceStorage, onlySaveAfterUserInteractions: true });
}

/**
 * The widths the person gave the sidebars in this or an earlier session. A layout of an earlier version is a share of the window: it is
 * read as the width that share is now, which is what that version would show, and saved, so it is not a share any more.
 */
export function readSidebarWidths(groupWidth: number, storage: LayoutStorage = workspaceStorage): SidebarWidths {
  const parse = (key: string): Record<string, number> | null => {
    const raw = storage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as Record<string, number>);
  };
  const saved = parse(SIDEBAR_WIDTHS_KEY);
  const shares = saved === null ? parse(`react-resizable-panels:${SHELL_LAYOUT_ID}`) : null;
  const widths: SidebarWidths = {};
  for (const id of ['primary', 'secondary'] as const) {
    const width = saved ? saved[id] : shares && ((shares[id] ?? 0) / 100) * groupWidth;
    // a share of zero is a sidebar that was hidden, not a width
    if (width) widths[id] = Math.round(Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, width)));
  }
  if (shares) writeSidebarWidths(widths, storage);
  return widths;
}

/**
 * A save of the sidebar widths waits a tick for the panel to have its new width on screen. A reset in between makes that save stale:
 * it would bring back the width the person reset, so the save carries the revision it was scheduled in.
 */
let sizesRevision = 0;
export function layoutSizesRevision(): number {
  return sizesRevision;
}

export function writeSidebarWidths(
  widths: SidebarWidths,
  storage: LayoutStorage = workspaceStorage,
  revision: number = sizesRevision,
): void {
  if (revision !== sizesRevision) return;
  storage.setItem(SIDEBAR_WIDTHS_KEY, JSON.stringify(widths));
}

/**
 * Forgets the saved widths and heights of every region (SHL-015) and tells the shell to apply the defaults: an imperative resize is
 * not saved (`onlySaveAfterUserInteractions`), so the stored layouts are removed here or the next session would bring them back.
 */
const sizesResetListeners = new Set<() => void>();
export function resetLayoutSizes(resolve: () => StorageLike | undefined = () => globalThis.localStorage): void {
  sizesRevision += 1;
  try {
    const store = resolve() as Storage | undefined;
    if (store) {
      const keys = Array.from({ length: store.length }, (_, index) => store.key(index) ?? '');
      for (const key of keys)
        if (key.includes(WORKSPACE_LAYOUT_ID) || key.includes(SHELL_LAYOUT_ID) || key === SIDEBAR_WIDTHS_KEY) store.removeItem(key);
    }
  } catch {
    // Not remembered either way.
  }
  for (const listener of sizesResetListeners) listener();
}

/** The shell subscribes to apply the default sizes to the panels that are on screen; returns the way to stop. */
export function onLayoutSizesReset(listener: () => void): () => void {
  sizesResetListeners.add(listener);
  return () => void sizesResetListeners.delete(listener);
}
