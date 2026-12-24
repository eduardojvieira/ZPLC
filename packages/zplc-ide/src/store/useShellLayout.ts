/**
 * What the shell remembers between sessions about its regions (UX-011, UX-012, UX-017): which activity is selected, whether
 * the sidebars are shown, and the mode of the project navigator. The sizes of the panels are the panel library's own
 * (`utils/layoutStorage.ts`). The saved document carries a version, and a document of another version, or one that does not
 * read, is not used: the defaults apply, field by field for a field that is wrong.
 */
import { create } from 'zustand';
import { resetLayoutSizes } from '../utils/layoutStorage';
import { useEditorGroups } from './useEditorGroups';
import { useIDEStore } from './useIDEStore';

export const SHELL_STATE_VERSION = 1;
export const SHELL_STATE_KEY = 'zplc-ide.shell';

export const ACTIVITY_VIEWS = ['project', 'search', 'tests', 'plant', 'learn'] as const;
export type ActivityView = (typeof ACTIVITY_VIEWS)[number];
export const NAVIGATOR_MODES = ['objects', 'files'] as const;
export type NavigatorMode = (typeof NAVIGATOR_MODES)[number];

export interface ShellState {
  activityView: ActivityView;
  navigatorMode: NavigatorMode;
  primaryVisible: boolean;
  secondaryVisible: boolean;
}

// The secondary sidebar starts hidden: the editor keeps the width a diagram or a long line needs, and the command bar has the button for
// it.
export const DEFAULT_SHELL_STATE: ShellState = {
  activityView: 'project',
  navigatorMode: 'objects',
  primaryVisible: true,
  secondaryVisible: false,
};

const oneOf = <T extends string>(choices: readonly T[], value: unknown, fallback: T): T =>
  typeof value === 'string' && (choices as readonly string[]).includes(value) ? (value as T) : fallback;

/** The state in a saved document; the defaults for anything that is not a document of this version. */
export function parseShellState(raw: string | null | undefined): ShellState {
  if (!raw) return DEFAULT_SHELL_STATE;
  try {
    const document: unknown = JSON.parse(raw);
    if (typeof document !== 'object' || document === null) return DEFAULT_SHELL_STATE;
    const saved = document as Record<string, unknown>;
    if (saved.version !== SHELL_STATE_VERSION) return DEFAULT_SHELL_STATE;
    return {
      activityView: oneOf(ACTIVITY_VIEWS, saved.activityView, DEFAULT_SHELL_STATE.activityView),
      navigatorMode: oneOf(NAVIGATOR_MODES, saved.navigatorMode, DEFAULT_SHELL_STATE.navigatorMode),
      primaryVisible: typeof saved.primaryVisible === 'boolean' ? saved.primaryVisible : DEFAULT_SHELL_STATE.primaryVisible,
      secondaryVisible: typeof saved.secondaryVisible === 'boolean' ? saved.secondaryVisible : DEFAULT_SHELL_STATE.secondaryVisible,
    };
  } catch {
    return DEFAULT_SHELL_STATE;
  }
}

export const serializeShellState = (state: ShellState): string =>
  JSON.stringify({
    version: SHELL_STATE_VERSION,
    activityView: state.activityView,
    navigatorMode: state.navigatorMode,
    primaryVisible: state.primaryVisible,
    secondaryVisible: state.secondaryVisible,
  });

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;
const storage = (): StorageLike | undefined => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
};

function read(): ShellState {
  try {
    return parseShellState(storage()?.getItem(SHELL_STATE_KEY));
  } catch {
    return DEFAULT_SHELL_STATE;
  }
}

/** What was shown before a document was maximised (SHL-007), so that the same command brings it back as it was. */
export interface MaximiseRestore {
  primaryVisible: boolean;
  secondaryVisible: boolean;
  /** Whether the results panel was collapsed; that panel's state is the IDE store's, so the shell applies it. */
  consoleCollapsed: boolean;
}

interface MaximiseState {
  /** Not saved: a window always opens with its regions shown. */
  maximised: boolean;
  restoreTo: MaximiseRestore | null;
  /**
   * The lesson layout hid the primary sidebar (XR-10) and the person has not changed it since. Not saved, and like a maximised
   * document what is saved is the sidebar shown: the hide is the lesson's, not the person's choice.
   */
  lessonHidPrimary: boolean;
  /** Counts the requests for an activity: asking again for the one that is selected is a request too. Not saved. */
  activityAsked: number;
}

interface ShellActions {
  /** Hides both sidebars and remembers what was shown; the results panel is the caller's to collapse. */
  maximise: (consoleCollapsed: boolean) => void;
  /** Shows the sidebars as they were and returns what was remembered, or null when nothing was maximised. */
  leaveMaximise: () => MaximiseRestore | null;
  /** Shows an activity in the primary sidebar and shows the sidebar. */
  showActivity: (view: ActivityView) => void;
  setNavigatorMode: (mode: NavigatorMode) => void;
  setPrimaryVisible: (visible: boolean) => void;
  setSecondaryVisible: (visible: boolean) => void;
  togglePrimary: () => void;
  toggleSecondary: () => void;
  /** Hides the primary sidebar for a lesson (XR-10); any other change to it makes it the person's again. */
  hidePrimaryForLesson: () => void;
  /** Leaving the lesson: shows the primary sidebar if the lesson hid it and the person has not changed it since. */
  showPrimaryAfterLesson: () => void;
  /** The shell's own fields back to the defaults, and not maximised; nothing else. */
  reset: () => void;
}

// A change of the primary sidebar by anyone but the lesson is the person's own: the lesson no longer owns the hide, and leaving a
// maximised editor does not bring that hide back.
const primaryTo =
  (primaryVisible: boolean) =>
  (state: ShellState & MaximiseState): Partial<ShellState & MaximiseState> =>
    state.primaryVisible === primaryVisible
      ? {}
      : {
          primaryVisible,
          lessonHidPrimary: false,
          ...(state.lessonHidPrimary && state.restoreTo && { restoreTo: { ...state.restoreTo, primaryVisible: true } }),
        };

export const useShellLayout = create<ShellState & MaximiseState & ShellActions>((set, get) => ({
  ...read(),
  maximised: false,
  restoreTo: null,
  lessonHidPrimary: false,
  activityAsked: 0,
  maximise: (consoleCollapsed) =>
    set((state) =>
      state.maximised
        ? state
        : {
            maximised: true,
            restoreTo: { primaryVisible: state.primaryVisible, secondaryVisible: state.secondaryVisible, consoleCollapsed },
            primaryVisible: false,
            secondaryVisible: false,
          },
    ),
  leaveMaximise: () => {
    const { maximised, restoreTo } = get();
    if (!maximised) return null;
    set({
      maximised: false,
      restoreTo: null,
      primaryVisible: restoreTo?.primaryVisible ?? true,
      secondaryVisible: restoreTo?.secondaryVisible ?? false,
    });
    return restoreTo;
  },
  showActivity: (activityView) => set((state) => ({ activityView, activityAsked: state.activityAsked + 1, ...primaryTo(true)(state) })),
  setNavigatorMode: (navigatorMode) => set({ navigatorMode }),
  setPrimaryVisible: (primaryVisible) => set(primaryTo(primaryVisible)),
  setSecondaryVisible: (secondaryVisible) => set({ secondaryVisible }),
  togglePrimary: () => set((state) => primaryTo(!state.primaryVisible)(state)),
  toggleSecondary: () => set((state) => ({ secondaryVisible: !state.secondaryVisible })),
  hidePrimaryForLesson: () => set((state) => (state.primaryVisible ? { primaryVisible: false, lessonHidPrimary: true } : state)),
  showPrimaryAfterLesson: () =>
    set((state) =>
      state.lessonHidPrimary
        ? {
            primaryVisible: true,
            lessonHidPrimary: false,
            // left while maximised: what Restore returns to was taken with the lesson's hide
            restoreTo: state.restoreTo && { ...state.restoreTo, primaryVisible: true },
          }
        : state,
    ),
  reset: () => set({ ...DEFAULT_SHELL_STATE, maximised: false, restoreTo: null, lessonHidPrimary: false }),
}));

// Saved as it changes; a window that cannot store (a private window, a full quota) keeps the choice for the session.
useShellLayout.subscribe((state) => {
  try {
    // A maximised document and a lesson's hide are states of the moment: what is saved is what the sidebars return to.
    const saved = { ...state, ...state.restoreTo, ...(state.lessonHidPrimary && { primaryVisible: true }) };
    storage()?.setItem(SHELL_STATE_KEY, serializeShellState(saved));
  } catch {
    /* not remembered */
  }
});

/**
 * Maximises the document (SHL-007): both sidebars and the results panel hide, and the same call shows them as they were.
 * The results panel is the IDE store's, so its collapsed state is remembered here with the sidebars'.
 */
export function toggleMaximise(): void {
  const layout = useShellLayout.getState();
  const ide = useIDEStore.getState();
  if (!layout.maximised) {
    layout.maximise(ide.isConsoleCollapsed);
    if (!ide.isConsoleCollapsed) ide.toggleConsole();
    return;
  }
  const before = layout.leaveMaximise();
  if (before && !before.consoleCollapsed && ide.isConsoleCollapsed) ide.toggleConsole();
}

/**
 * Reset layout (SHL-015): the regions, the sizes, the results panel (expanded, on Output) and the editor area (one group) return to
 * the defaults. Preferences, the project and its files are not touched.
 */
export function resetLayout(): void {
  useShellLayout.getState().reset();
  const ide = useIDEStore.getState();
  ide.setActiveConsoleTab('output');
  if (ide.isConsoleCollapsed) ide.toggleConsole();
  useEditorGroups.getState().reset();
  resetLayoutSizes();
}
