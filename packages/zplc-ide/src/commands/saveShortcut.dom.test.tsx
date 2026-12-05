import { afterEach, describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { bindCommands, resetCommandsForTest } = await import('./bus');
const { useCommandShortcuts } = await import('./useCommandHost');
const { useState } = await import('react');
const { announcementsSnapshot, resetAnnouncements } = await import('../utils/announce');

/** The document a draft field applies to, as an editor holds it. */
let doc = 'Old';
/** A field of the Inspector or a form: what is typed is applied on Enter or blur; `refuse` keeps a value it does not accept, marked. */
function Draft({ refuse = false }: { refuse?: boolean }) {
  const [text, setText] = useState(doc);
  const [error, setError] = useState(false);
  const commit = () => {
    if (refuse && text === 'bad') return setError(true);
    setError(false);
    doc = text;
  };
  return (
    <input
      aria-label="Name"
      aria-invalid={error ? 'true' : undefined}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
  );
}
/** A comment edited in place (LD rung, FBD node, SFC step): applying it closes the field and shows the text again. */
function InPlace() {
  const [editing, setEditing] = useState(true);
  const [text, setText] = useState(doc);
  return (
    <div>
      {editing ? (
        <input
          aria-label="Comment"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            doc = text;
            setEditing(false);
          }}
        />
      ) : (
        <span role="button" tabIndex={0}>
          {doc}
        </span>
      )}
    </div>
  );
}
function Fields({ children }: { children: import('react').ReactNode }) {
  useCommandShortcuts();
  return <>{children}</>;
}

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

  it('FLW-005 Ctrl+S in a field applies what was typed first, saves it, and leaves the focus in the field', async () => {
    doc = 'Old';
    const saved: string[] = [];
    bindCommands({ 'file.save': () => void saved.push(doc) });
    const { user } = await dom.render(
      <Fields>
        <Draft />
      </Fields>,
    );
    const field = dom.screen.getByLabelText('Name');
    await user.clear(field);
    await user.type(field, 'Conveyor');
    press(field, ctrlS);
    expect(saved).toEqual(['Conveyor']);
    expect(document.activeElement).toBe(field);
  });

  it('FLW-005 Ctrl+S in a comment edited in place applies it and saves it; the focus goes to the comment shown again', async () => {
    doc = 'Old';
    const saved: string[] = [];
    bindCommands({ 'file.save': () => void saved.push(doc) });
    const { user } = await dom.render(
      <Fields>
        <InPlace />
      </Fields>,
    );
    const field = dom.screen.getByLabelText('Comment');
    field.focus();
    await user.clear(field);
    await user.type(field, 'Start the pump');
    press(field, ctrlS);
    expect(saved).toEqual(['Start the pump']);
    expect(document.activeElement).toBe(dom.screen.getByRole('button', { name: 'Start the pump' }));
  });

  it('FLW-005 a value the field refuses stays in it, and Ctrl+S does not save or claim it', async () => {
    doc = 'Old';
    resetAnnouncements();
    const saved: string[] = [];
    bindCommands({ 'file.save': () => void saved.push(doc) });
    const { user } = await dom.render(
      <Fields>
        <Draft refuse />
      </Fields>,
    );
    const field = dom.screen.getByLabelText('Name') as HTMLInputElement;
    await user.clear(field);
    await user.type(field, 'bad');
    press(field, ctrlS);
    expect(saved).toEqual([]);
    expect(field.value).toBe('bad');
    expect(document.activeElement).toBe(field);
    expect(announcementsSnapshot().assertive.message).toBe(dom.t('toolbarMsg.fieldRefused', { name: 'Name' }));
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
