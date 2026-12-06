/**
 * Where Tab goes inside a modal dialog. `count` is the number of tab stops, `index` where focus is: a stop's index, a half
 * index (1.5) for focus on something between two stops that is not one itself (a radio out of the tab sequence, an editor's
 * text area, the heading the dialog focused), or null when focus is outside the dialog. Inside the list Tab is the
 * browser's; past either end and from outside the dialog it wraps, so focus never leaves a modal and never needs the mouse
 * to come back (UX-025).
 */
export function trapTab(count: number, index: number | null, shift: boolean): { prevent: boolean; focus: number } {
  if (count === 0) return { prevent: true, focus: -1 };
  if (index === null) return { prevent: true, focus: shift ? count - 1 : 0 };
  if (shift && index <= 0) return { prevent: true, focus: count - 1 };
  if (!shift && index >= count - 1) return { prevent: true, focus: 0 };
  return { prevent: false, focus: -1 };
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), ' +
  'summary, [tabindex]';

/**
 * The controls of `container` that Tab stops on, in document order: what the browser's tab sequence holds, so a roving
 * tabindex -1 control and an unchecked radio of a group that has a checked one are left out.
 */
export function tabStops(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => {
    if (element.tabIndex < 0 || element.getAttribute('aria-hidden') === 'true' || element.offsetParent === null) return false;
    if (!(element instanceof HTMLInputElement) || element.type !== 'radio' || element.checked || !element.name) return true;
    const group = container.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(element.name)}"]`);
    return !Array.from(group).some((radio) => radio.checked);
  });
}

/**
 * Keeps a Tab keydown inside `container`; every modal routes its Tab through this. Focus on an element that is not a stop
 * counts from its place in the document, so Tab from a radio group, link or editor at the end of the dialog wraps instead
 * of leaving it.
 */
export function trapTabKey(container: HTMLElement, event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'preventDefault'>): void {
  if (event.key !== 'Tab') return;
  const stops = tabStops(container);
  const active = document.activeElement;
  let index: number | null = null;
  if (active && container.contains(active)) {
    index = stops.indexOf(active as HTMLElement);
    if (index < 0) {
      index = stops.filter((stop) => (stop.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).length - 0.5;
    }
  }
  const move = trapTab(stops.length, index, event.shiftKey);
  if (!move.prevent) return;
  event.preventDefault();
  (move.focus < 0 ? container : stops[move.focus]!).focus();
}
