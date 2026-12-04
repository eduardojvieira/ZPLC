/**
 * The modal dialogs that are open, in order, and the scroll lock they share. Only the topmost handles Escape and Tab,
 * and closing one of two nested dialogs does not release the scroll under the other.
 */
const stack: symbol[] = [];
let original = '';

export interface ModalHandle {
  isTop: () => boolean;
  release: () => void;
}

/**
 * Whether a modal dialog is open. A control that takes the focus late (an editor that finishes opening a file after the
 * person already opened the command palette) leaves the focus where the dialog holds it.
 */
export const isModalOpen = (): boolean => stack.length > 0;

export function registerModal(): ModalHandle {
  const token = Symbol('modal');
  if (typeof document === 'undefined') return { isTop: () => true, release: () => undefined };
  if (stack.length === 0) {
    original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  stack.push(token);
  return {
    isTop: () => stack[stack.length - 1] === token,
    release: () => {
      const index = stack.indexOf(token);
      if (index < 0) return;
      stack.splice(index, 1);
      if (stack.length === 0) document.body.style.overflow = original;
    },
  };
}
