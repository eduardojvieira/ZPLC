let moving = false;

/** Moves the focus for the program, not for the person: the tooltip of the control stays closed. */
export function focusFromProgram(element: HTMLElement): void {
  moving = true;
  try {
    element.focus();
  } finally {
    moving = false;
  }
}

/** Whether the focus event being handled is a move of `focusFromProgram` (the event is synchronous). */
export const isProgramFocus = (): boolean => moving;
