/**
 * The keyboard stays with the editor when the element that holds the focus goes away (SU-19): an undo that removes the selected
 * element, or a button that is replaced by what it added, leaves the focus on the page, where no key of the editor is heard.
 */

import { useEffect, type RefObject } from 'react';
import { keysBelongToControl } from './keymap';

/**
 * Whether the person took the focus from the diagram since `before` had it, to a field, a button or a dialog. A request for the focus that
 * waited for a frame stops then: what they type next is not for the diagram (LNG-012).
 */
export function focusWentAway(root: HTMLElement | null, before: Element | null): boolean {
  const now = document.activeElement;
  return now !== null && now !== before && now !== document.body && (!root?.contains(now) || keysBelongToControl(now));
}

export function useKeepFocusInside(rootRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let held: Element | null = root.contains(document.activeElement) ? document.activeElement : null;
    const hold = (event: FocusEvent) => {
      held = event.target as Element;
    };
    const removed = new MutationObserver(() => {
      if (!held || root.contains(held) || document.activeElement !== document.body) return;
      held = null;
      root.focus({ preventScroll: true });
    });
    root.addEventListener('focusin', hold);
    removed.observe(root, { childList: true, subtree: true });
    return () => {
      removed.disconnect();
      root.removeEventListener('focusin', hold);
    };
  }, [rootRef]);
}
