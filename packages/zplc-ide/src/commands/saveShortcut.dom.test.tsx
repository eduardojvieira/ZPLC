import { afterEach, describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { bindCommands, resetCommandsForTest } = await import('./bus');
const { useCommandShortcuts } = await import('./useCommandHost');

function Harness() {
  useCommandShortcuts();
  return (
    <>
      <input aria-label="code" />
      <textarea aria-label="Notes" />
      <button type="button">Plant</button>
    </>
  );
}

const press = (target: Element, init: KeyboardEventInit) => {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  dom.act(() => {
    target.dispatchEvent(event);
  });
  return event;
};
const ctrlS = { key: 's', code: 'KeyS', ctrlKey: true } as const;

afterEach(() => resetCommandsForTest());

describe('file.save from the keyboard', () => {
  it('FLW-005 Ctrl+S saves with the focus in a text field of the Inspector or a form', () => {
    const ran: string[] = [];
    bindCommands({ 'file.save': () => void ran.push('file.save') });
    dom.render(<Harness />);
    for (const name of ['code', 'Notes']) {
      const field = dom.screen.getByLabelText(name);
      field.focus();
      expect(press(field, ctrlS).defaultPrevented).toBe(true);
    }
    expect(ran).toEqual(['file.save', 'file.save']);
  });

  it('FLW-005 Ctrl+S still saves with the focus outside a text field', () => {
    const ran: string[] = [];
    bindCommands({ 'file.save': () => void ran.push('file.save') });
    dom.render(<Harness />);
    const button = dom.screen.getByRole('button', { name: 'Plant' });
    button.focus();
    press(button, ctrlS);
    expect(ran).toEqual(['file.save']);
  });

  it('another command shortcut still leaves a text field its own keys', () => {
    const ran: string[] = [];
    bindCommands({ 'build.compile': () => void ran.push('build.compile'), 'file.save': () => void ran.push('file.save') });
    dom.render(<Harness />);
    const field = dom.screen.getByLabelText('code');
    field.focus();
    const event = press(field, { key: 'b', code: 'KeyB', ctrlKey: true });
    expect(event.defaultPrevented).toBe(false);
    expect(ran).toEqual([]);
  });
});
