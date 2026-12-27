/**
 * What the declarations pane of each diagram shows (LNG-031, LNG-033): the variables, the selected element of a chart, or
 * nothing. It is kept by file while the window is open, so a tab that is left and opened again is as it was, and a key of the
 * canvas and the button of the pane do the same thing.
 */

import { create } from 'zustand';

export type PaneView = 'variables' | 'element' | 'closed';

export const usePaneState = create<{ views: ReadonlyMap<string, PaneView>; focus: number }>(() => ({ views: new Map(), focus: 0 }));

/** Shows the view, and moves the focus to its button, or back to the diagram when it closes. */
export function showPane(file: string | null, view: PaneView): void {
  if (file === null) return;
  usePaneState.setState((state) => ({ views: new Map(state.views).set(file, view), focus: state.focus + 1 }));
}

/** The view a file opens with, when nobody chose one yet. The focus stays where it is. */
export function openPane(file: string | null, view: PaneView): void {
  if (file !== null && !usePaneState.getState().views.has(file))
    usePaneState.setState((state) => ({ views: new Map(state.views).set(file, view) }));
}

/** The key of a view: it opens it, and closes it when it is the one shown. */
export function togglePane(file: string | null, view: Exclude<PaneView, 'closed'>): void {
  if (file !== null) showPane(file, usePaneState.getState().views.get(file) === view ? 'closed' : view);
}
