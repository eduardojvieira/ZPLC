/** The Guide: the lesson of an open lesson workspace, in the secondary sidebar on every activity (GDE-001). */
import { useLayoutEffect, useRef } from 'react';
import { useWorkspaceTestResult } from '../../shell/workspaceTestResult';
import { focusFromProgram } from '../../ui/logic/programFocus';
import { Guide } from './Guide';

const CONTROLS = 'button, summary, a[href], input, select, textarea, [tabindex]';
/** What tells one control of the Guide from another, in either sidebar. */
const describeControl = (control: Element): string =>
  `${control.tagName} ${control.id} ${control.getAttribute('aria-label') ?? control.textContent}`;
const describeDetails = (details: Element): string => describeControl(details.querySelector('summary') ?? details);
const scrollerOf = (guide: Element): Element | null => guide.querySelector('#learn-title')?.closest('.overflow-y-auto') ?? null;

/** Where the person is in a Guide: what is open, how far it is scrolled and the control with the focus. */
interface Place {
  open: Set<string>;
  scrollTop: number;
  focus: string | null;
}

const placeIn = (guide: Element): Place => ({
  open: new Set([...guide.querySelectorAll('details[open]')].map(describeDetails)),
  scrollTop: scrollerOf(guide)?.scrollTop ?? 0,
  focus: guide.contains(document.activeElement) ? describeControl(document.activeElement!) : null,
});

function restorePlace(guide: Element, place: Place): void {
  for (const details of guide.querySelectorAll('details')) if (place.open.has(describeDetails(details))) details.open = true;
  if (place.focus !== null) {
    const same = [...guide.querySelectorAll<HTMLElement>(CONTROLS)].find((control) => describeControl(control) === place.focus);
    if (same) focusFromProgram(same);
    // the control is not there, or cannot take the focus now: the title of the Guide can
    if (!same || document.activeElement !== same) guide.querySelector<HTMLElement>('#learn-title')?.focus();
  }
  const scroller = scrollerOf(guide);
  if (scroller) scroller.scrollTop = place.scrollTop;
}

/** The place in a Guide that has just gone, until the end of the same update. */
let leaving: Place | null = null;

export function GuideView() {
  const presentation = useWorkspaceTestResult((state) => state.presentation);
  const frame = useRef<HTMLDivElement>(null);
  // A change of the window's width takes the Guide to the other sidebar (UX-023): one Guide goes and another comes in the same update.
  // The person keeps the place, and the focus does not fall to the page body (UX-025). The stage is in the store (`useLearnUi`).
  useLayoutEffect(() => {
    const guide = frame.current;
    if (!guide) return undefined;
    if (leaving) restorePlace(guide, leaving);
    leaving = null;
    return () => {
      leaving = placeIn(guide);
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
