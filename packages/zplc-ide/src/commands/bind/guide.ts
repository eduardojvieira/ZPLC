/** The Guide commands (plan-u3.md: G2 binds the lesson ones here; G5 binds the jump to the command bar). */
import { useEffect } from 'react';
import { applyLessonLayout } from '../../store/useLearnLayout';
import { bindCommands } from '../bus';

/**
 * The last control outside the command bar that had the focus: where the focus was just before it entered the bar, whatever moved it
 * there (the jump, Tab, or Run handing it to Pause). A press from the bar gives it back (plan-u3 G5: "returns to the last focused region").
 */
let origin: HTMLElement | null = null;
/** Escape goes back only after a jump, until the focus has gone back. */
let jumped = false;

const commandBar = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-command-bar]');

/** An open menu or popup in the bar owns Escape: it closes first, and the next Escape goes back. */
const popupOwnsEscape = (active: Element | null): boolean =>
  Boolean(active?.closest('[role="menu"], [role="listbox"], [role="dialog"]')) || active?.getAttribute('aria-expanded') === 'true';

const giveFocusBack = (): void => {
  jumped = false;
  if (origin?.isConnected) origin.focus();
  // A control that left the document, or can no longer take the focus, is not where the person was: the document is.
  if (!origin || document.activeElement !== origin) document.querySelector<HTMLElement>('main')?.focus();
};

const trackOrigin = (event: FocusEvent): void => {
  if (event.target instanceof HTMLElement && !commandBar()?.contains(event.target)) origin = event.target;
};

/** `view.focusCommandBar` (FND-002, UX-025): to the command bar from anywhere, back to where the person was on a second press. */
export function focusCommandBar(): void {
  const bar = commandBar();
  if (!bar) return;
  if (bar.contains(document.activeElement)) return giveFocusBack();
  const first = bar.querySelector<HTMLElement>('button:not(:disabled)');
  if (!first) return;
  jumped = true;
  first.focus();
}

export function useGuideCommands(): void {
  useEffect(() => {
    const unbind = bindCommands({ 'view.focusCommandBar': focusCommandBar, 'view.lessonLayout': () => applyLessonLayout() });
    const onKeyDown = (event: KeyboardEvent): void => {
      const active = document.activeElement;
      if (event.key === 'Escape' && jumped && commandBar()?.contains(active) && !popupOwnsEscape(active)) {
        event.preventDefault();
        giveFocusBack();
      }
    };
    // The capture phase: the bar's controls open a tooltip on focus, and the tooltip stops Escape from bubbling (Tooltip.tsx).
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', trackOrigin);
    return () => {
      unbind();
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', trackOrigin);
    };
  }, []);
}

/**
 * `learn.check` (GDE-004): the Guide hands over the function its Check button calls; the command is listed while a Guide is shown.
 * Null is a Guide with no Check button, while the texts of the lessons are not loaded: it has no place for the result.
 */
export function useGuideCheckCommand(check: (() => void) | null): void {
  useEffect(() => (check ? bindCommands({ 'learn.check': check }) : undefined), [check]);
}
