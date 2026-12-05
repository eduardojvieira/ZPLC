import { afterEach, describe, expect, it } from 'bun:test';
import { isFocused, setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { resetCommandsForTest } = await import('./bus');
const { useCommandShortcuts } = await import('./useCommandHost');
const { useGuideCommands } = await import('./bind/guide');
const { focusSoon } = await import('./bind/layout');
const { IconButton } = await import('../ui/Button');
const { BuildMenu } = await import('../components/ToolbarBuildMenu');
const { ThemeMenu } = await import('../components/ToolbarThemeMenu');
const { useDropdownMenu } = await import('../components/useDropdownMenu');

const noop = () => {};

function RealBuildMenu() {
  const menu = useDropdownMenu();
  return (
    <BuildMenu
      menu={menu}
      onCompile={noop}
      onGenerateSt={undefined}
      onDownloadBytecode={noop}
      onViewAssembly={noop}
      hasCurrentCompileResult
    />
  );
}

function Harness() {
  useCommandShortcuts();
  useGuideCommands();
  return (
    <>
      <div role="toolbar" data-command-bar aria-label="Command bar">
        {/* The bar's first control shows its tooltip on focus, and the tooltip stops Escape from bubbling (UX-001). */}
        <IconButton label="Save" icon="S" />
        <button type="button">Build</button>
        {/* The real inline menus of the bar: their items render inside the bar, not in a portal. */}
        <RealBuildMenu />
        <ThemeMenu />
      </div>
      <main>
        <textarea aria-label="Code editor" />
        <button type="button" id="editor-tab-plant">
          Plant
        </button>
      </main>
    </>
  );
}

const press = (target: Element, init: KeyboardEventInit) =>
  dom.act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  });
const chord = { key: 'c', code: 'KeyC', ctrlKey: true, altKey: true } as const;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** The focus is on `target` after the frame a menu uses to move it, and it stays there. */
const focusStaysOn = async (target: Element) => {
  await pause(50);
  expect(document.activeElement).toBe(target);
  await pause(100);
  expect(document.activeElement).toBe(target);
};

afterEach(() => resetCommandsForTest());

describe('view.focusCommandBar', () => {
  it('FND-002 view.focusCommandBar moves focus to the command bar from a document and back', async () => {
    dom.render(<Harness />);
    const editor = dom.screen.getByLabelText('Code editor');
    const first = dom.screen.getByRole('button', { name: 'Save' });
    editor.focus();
    press(editor, chord);
    await dom.waitFor(() => expect(document.activeElement).toBe(first));
    press(first, chord);
    await dom.waitFor(() => expect(document.activeElement).toBe(editor));
    press(editor, chord);
    await dom.waitFor(() => expect(document.activeElement).toBe(first));
    press(first, { key: 'Escape', code: 'Escape' });
    await dom.waitFor(() => expect(document.activeElement).toBe(editor));
  });

  it('UX-025 view.focusCommandBar works inside the code editor without Ctrl+M', async () => {
    dom.render(<Harness />);
    const editor = dom.screen.getByLabelText('Code editor');
    editor.focus();
    expect(editor.tagName).toBe('TEXTAREA'); // Monaco takes the keyboard in a textarea
    press(editor, chord);
    await dom.waitFor(() => expect(dom.screen.getByRole('toolbar').contains(document.activeElement)).toBe(true));
  });

  it('UX-025 Escape gives the focus back though the tooltip of the focused control stops the key', async () => {
    dom.render(<Harness />);
    const editor = dom.screen.getByLabelText('Code editor');
    const save = dom.screen.getByRole('button', { name: 'Save' });
    editor.focus();
    press(editor, chord);
    await dom.waitFor(() => expect(document.activeElement).toBe(save));
    await dom.waitFor(() => expect(dom.screen.getByRole('tooltip')).toBeTruthy()); // open at once on keyboard focus
    press(save, { key: 'Escape', code: 'Escape' });
    await dom.waitFor(() => expect(document.activeElement).toBe(editor));
  });

  for (const [name, controls] of [
    ['Build', 'toolbar-build-menu'],
    ['Theme', 'toolbar-theme-menu'],
  ] as const) {
    it(`UX-025 Escape in the ${name} menu of the bar closes the menu and keeps the way back to the editor`, async () => {
      dom.render(<Harness />);
      const editor = dom.screen.getByLabelText('Code editor');
      const save = dom.screen.getByRole('button', { name: 'Save' });
      const trigger = document.querySelector<HTMLElement>(`[aria-controls="${controls}"]`)!;
      editor.focus();
      press(editor, chord);
      await dom.waitFor(() => expect(document.activeElement).toBe(save));
      trigger.focus();
      dom.act(() => trigger.click());
      await dom.waitFor(() => expect(document.getElementById(controls)?.contains(document.activeElement)).toBe(true));
      press(document.activeElement!, { key: 'Escape', code: 'Escape' });
      await dom.waitFor(() => expect(document.getElementById(controls)).toBeNull());
      await focusStaysOn(trigger);
      press(trigger, { key: 'Escape', code: 'Escape' });
      await focusStaysOn(editor);
    });

    it(`UX-025 Escape on the closed ${name} menu trigger after the jump returns to the editor and stays there`, async () => {
      dom.render(<Harness />);
      const editor = dom.screen.getByLabelText('Code editor');
      const save = dom.screen.getByRole('button', { name: 'Save' });
      const trigger = document.querySelector<HTMLElement>(`[aria-controls="${controls}"]`)!;
      editor.focus();
      press(editor, chord);
      await dom.waitFor(() => expect(document.activeElement).toBe(save));
      trigger.focus(); // Tab to the closed trigger
      press(trigger, { key: 'Escape', code: 'Escape' });
      await focusStaysOn(editor);
    });
  }

  it('UX-025 a second press goes back to where the focus was just before it entered the bar, not to an older jump', async () => {
    dom.render(<Harness />);
    const editor = dom.screen.getByLabelText('Code editor');
    const plantTab = dom.screen.getByRole('button', { name: 'Plant' });
    const build = dom.screen.getByRole('button', { name: 'Build' });
    plantTab.focus();
    press(plantTab, chord); // an earlier jump from the Plant tab, never pressed back
    await dom.waitFor(() => expect(dom.screen.getByRole('toolbar').contains(document.activeElement)).toBe(true));
    editor.focus(); // the person goes back to the editor another way
    build.focus(); // F5: the bar's Pause takes the focus programmatically (Toolbar.tsx pendingExecutionFocusRef)
    press(build, chord);
    await dom.waitFor(() => expect(isFocused(editor)).toBe(true));
  });

  it('UX-025 a second press does not go back to a control that can no longer take the focus', async () => {
    dom.render(<Harness />);
    const main = document.querySelector('main')!;
    main.tabIndex = -1; // as the editor region of WorkbenchShell
    const plantTab = dom.screen.getByRole('button', { name: 'Plant' }) as HTMLButtonElement;
    plantTab.focus();
    press(plantTab, chord);
    await dom.waitFor(() => expect(dom.screen.getByRole('toolbar').contains(document.activeElement)).toBe(true));
    plantTab.disabled = true;
    press(document.activeElement!, chord);
    await dom.waitFor(() => expect(isFocused(main)).toBe(true));
  });

  it('a view command that takes the focus later leaves it in the command bar when Ctrl+Alt+C came first', async () => {
    dom.render(<Harness />);
    const editor = dom.screen.getByLabelText('Code editor');
    const save = dom.screen.getByRole('button', { name: 'Save' });
    editor.focus();
    focusSoon('#editor-tab-plant'); // view.plant from the palette: the Plant tab takes the focus once the palette has closed
    press(editor, chord);
    expect(document.activeElement).toBe(save);
    await focusStaysOn(save);
  });

  it('a view command still takes the focus to its surface when no key came in between', async () => {
    dom.render(<Harness />);
    const editor = dom.screen.getByLabelText('Code editor');
    editor.focus();
    focusSoon('#editor-tab-plant');
    await focusStaysOn(dom.screen.getByRole('button', { name: 'Plant' }));
  });
});
