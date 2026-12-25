/** The Guide: the lesson of an open lesson workspace, in the secondary sidebar on every activity (GDE-001). */
import { useLayoutEffect, useRef } from 'react';
import { useWorkspaceTestResult } from '../../shell/workspaceTestResult';
import { focusFromProgram } from '../../ui/logic/programFocus';
import { Guide } from './Guide';

/** What tells one control of the Guide from another, in either sidebar. */
const describeControl = (control: Element): string =>
  `${control.tagName} ${control.id} ${control.getAttribute('aria-label') ?? control.textContent}`;
const CONTROLS = 'button, summary, a[href], input, select, textarea, [tabindex]';

/** The control that had the focus in a Guide that has just gone, until the end of the same update. */
let leaving: string | null = null;

export function GuideView() {
  const presentation = useWorkspaceTestResult((state) => state.presentation);
  const frame = useRef<HTMLDivElement>(null);
  // A change of the window's width takes the Guide to the other sidebar (UX-023): one Guide goes and another comes in the same update,
  // and the focus would fall to the page body (UX-025). It goes to the same control, or to the title when that control is not there.
  useLayoutEffect(() => {
    const element = frame.current;
    if (leaving !== null && element) {
      const same = [...element.querySelectorAll<HTMLElement>(CONTROLS)].find((control) => describeControl(control) === leaving);
      leaving = null;
      if (same) focusFromProgram(same);
      if (!same || document.activeElement !== same) element.querySelector<HTMLElement>('#learn-title')?.focus();
    }
    return () => {
      const active = document.activeElement;
      if (!active || !element?.contains(active)) return;
      leaving = describeControl(active);
      queueMicrotask(() => {
        leaving = null;
      });
    };
  }, []);
  return (
    <div ref={frame} className="h-full">
      <Guide workspaceTestPresentation={presentation} />
    </div>
  );
}
