import { describe, expect, it } from 'bun:test';
import { isFocused, setupDom, stubMonaco, stubProjectLoader } from '../test/dom';
import { memoryFolder } from '../test/memoryFolder';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { useIDEStore } = await import('../store/useIDEStore');
const { Console } = await import('./Console');
const { usePlantMapProblems } = await import('../plant/ui/plantMapProblems');
const { publishCommandState, resetCommandsForTest } = await import('../commands/bus');

function open(tab: string, over: Record<string, unknown> = {}) {
  dom.patchStore(useIDEStore, {
    isConsoleCollapsed: false,
    activeConsoleTab: tab as never,
    consoleEntries: [],
    compilerMessages: [],
    compilerMessagesChecked: false,
    isProjectOpen: true,
    ...over,
  } as never);
}

describe('Output, Problems and Tests tabs (IDE-020, IDE-031) in a DOM', () => {
  it('collapsed, it offers a named button that expands the panel', async () => {
    open('output', { isConsoleCollapsed: true });
    const { user } = dom.render(<Console />);
    await user.click(dom.screen.getByRole('button', { name: dom.t('console.expandWorkbenchPanel') }));
    expect(useIDEStore.getState().isConsoleCollapsed).toBe(false);
  });

  it('is a named tab list with one selected tab that owns the tab panel', () => {
    open('output');
    dom.render(<Console />);
    expect(dom.screen.getByRole('tablist', { name: dom.t('console.workbenchPanels') })).toBeTruthy();
    const selected = dom.screen.getAllByRole('tab').filter((tab) => tab.getAttribute('aria-selected') === 'true');
    expect(selected).toHaveLength(1);
    expect(dom.screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(selected[0]!.id);
    expect(selected[0]!.tabIndex).toBe(0);
  });

  it('a wrong point of the plant map is a warning of the plant map, and no error of the build', () => {
    const problem = {
      signal: 'Belt1.run',
      kind: 'unknown',
      message: '',
      detail: { point: 'Main.Nope', found: '', type: 'output' },
    } as const;
    open('problems', { compilerMessagesChecked: true, directoryHandle: null });
    dom.patchStore(usePlantMapProblems, { problems: [], built: [problem], tellBuilt: () => undefined });
    dom.render(<Console />);
    expect(dom.screen.getByRole('tabpanel').textContent).toContain('0 errors · 1 warning');
    expect(dom.screen.getByRole('button', { name: /Main\.Nope/ }).textContent).toContain(dom.t('configEditor.plantMap.title'));
  });

  it('checks the plant map of the project after a build, with nothing of the plant open', async () => {
    const { disk, directory } = memoryFolder();
    const signals = { 'Belt1.run': { direction: 'command', type: 'BOOL', point: 'Main.Nope' } };
    disk.set('scene.json', '{}');
    disk.set('plant-map.json', JSON.stringify({ schemaVersion: 2, target: { scene: 'S' }, signals }));
    dom.patchStore(usePlantMapProblems, { problems: [], built: [] });
    open('problems', { directoryHandle: directory(''), compilerRunId: 7, sameSourceRuns: undefined, builtProgram: null });
    dom.render(<Console />);
    await dom.settle();
    expect(dom.screen.queryByRole('button', { name: /Main\.Nope/ })).toBeNull();
    await dom.act(async () => useIDEStore.setState({ builtProgram: { debugMap: { pou: {} } as never, compilerRunId: 7 } }));
    await dom.waitFor(() => expect(dom.screen.getByRole('button', { name: /Main\.Nope/ })).toBeTruthy());
  });

  it('a build error stays where it is when the live check and the plant report: a click aimed at it does not fall beside it', async () => {
    const file = { id: 'a', name: 'a.st', path: 'src/a.st', type: 'file', language: 'ST', content: 'X := ;', isModified: false };
    const identity = { projectSession: 7, compilerRunId: 3, fileId: 'a', file: 'src/a.st' };
    open('problems', {
      ...identity,
      fileTree: { id: '', name: 'p', path: '', type: 'directory', children: [file] },
      loadedFiles: new Map([['a', file]]),
      activeFileId: 'a',
      stBufferDiagnostics: null,
      compilerMessages: [{ type: 'error', message: 'Build says no', file: 'src/a.st', line: 1, timestamp: new Date() }],
      compilerMessagesChecked: true,
    });
    dom.patchStore(usePlantMapProblems, { problems: [] });
    dom.render(<Console />);
    const row = dom.screen.getByRole('button', { name: /Build says no/ });
    /** The text of the tab above the row, which is what gives the row its height on the screen. */
    const above = () => {
      const range = document.createRange();
      range.setStart(dom.screen.getByRole('tabpanel'), 0);
      range.setEndBefore(row);
      // the summary is one line that is always there; only its counts change
      return range.toString().replace(/\d+ (error|warning)s?/g, '$1');
    };
    const before = above();

    await dom.act(async () => {
      useIDEStore.setState({
        stBufferDiagnostics: { ...identity, diagnostics: [{ type: 'error', message: 'Live says no', line: 1, column: 6 }] } as never,
      });
      usePlantMapProblems.setState({ problems: [{ signal: 'run', kind: 'other', message: 'Plant says no' }] });
    });
    expect(dom.screen.getByText('Live says no')).toBeTruthy();
    expect(dom.screen.getByText('Plant says no')).toBeTruthy();
    expect(row.isConnected).toBe(true);
    expect(above()).toBe(before);
  });

  it('the arrows, Home and End move the selection and the focus between tabs', async () => {
    open('output');
    const { user } = dom.render(<Console />);
    const tabs = dom.screen.getAllByRole('tab');
    const first = tabs[0]!;
    first.focus();
    await dom.act(async () => {
      useIDEStore.setState({ activeConsoleTab: first.id.replace('console-tab-', '') as never });
    });
    await user.keyboard('{ArrowRight}');
    const second = dom.screen.getAllByRole('tab')[1]!;
    expect(second.getAttribute('aria-selected')).toBe('true');
    expect(isFocused(second)).toBe(true);
    await user.keyboard('{End}');
    const all = dom.screen.getAllByRole('tab');
    expect(all.at(-1)!.getAttribute('aria-selected')).toBe('true');
    await user.keyboard('{Home}');
    expect(dom.screen.getAllByRole('tab')[0]!.getAttribute('aria-selected')).toBe('true');
    await user.keyboard('{ArrowLeft}');
    expect(dom.screen.getAllByRole('tab').at(-1)!.getAttribute('aria-selected')).toBe('true');
  });

  it('Output with no message shows an empty state; with messages lists them and Clear empties the list', async () => {
    open('output');
    const { user } = dom.render(<Console />);
    expect(dom.screen.getByText(dom.t('panel.output.empty.title'))).toBeTruthy();
    await dom.act(async () => {
      useIDEStore.getState().addConsoleEntry({ type: 'info', message: 'Build finished', source: 'compiler', step: true });
    });
    expect(dom.screen.getByText('Build finished')).toBeTruthy();
    await user.click(dom.screen.getByRole('button', { name: /^Clear/i }));
    expect(dom.screen.queryByText('Build finished')).toBeNull();
  });

  it('Problems shows the message with its location and Clear empties it', async () => {
    open('problems', {
      compilerMessages: [{ id: 'm1', severity: 'error', message: 'Undeclared variable Speed', file: 'src/main.st', line: 4, column: 3 }],
      compilerMessagesChecked: true,
    });
    const { user } = dom.render(<Console />);
    expect(document.getElementById('console-tab-problems')?.getAttribute('aria-selected')).toBe('true');
    await dom.waitFor(() => expect(document.body.textContent).toContain('Undeclared variable Speed'));
    await user.click(dom.screen.getByRole('button', { name: /^Clear/i }));
    expect(useIDEStore.getState().compilerMessages).toHaveLength(0);
  });

  it('Problems shows an earlier-build note instead of No problems found after an outside reload', async () => {
    open('problems', {
      compilerMessages: [],
      compilerMessagesChecked: true,
      compilerResultsFromEarlierBuild: true,
    });
    dom.render(<Console />);
    expect(dom.screen.getByText('The files changed outside ZPLC after the last build. Build again to see its problems.')).toBeTruthy();
    expect(dom.screen.queryByText(dom.t('panel.problems.empty.title'))).toBeNull();

    await dom.act(async () => {
      useIDEStore.getState().clearCompilerMessages();
      useIDEStore.getState().markCompilerMessagesChecked();
    });
    expect(dom.screen.queryByText('The files changed outside ZPLC after the last build. Build again to see its problems.')).toBeNull();
    expect(dom.screen.getByText(dom.t('panel.problems.empty.title'))).toBeTruthy();
    expect(dom.screen.getByText(dom.t('panel.problems.empty.checked'))).toBeTruthy();
  });

  it('Problems still shows No problems found after a clean build with no outside change', () => {
    open('problems', {
      compilerMessages: [],
      compilerMessagesChecked: true,
      compilerResultsFromEarlierBuild: false,
    });
    dom.render(<Console />);
    expect(dom.screen.getByText(dom.t('panel.problems.empty.title'))).toBeTruthy();
    expect(dom.screen.getByText(dom.t('panel.problems.empty.checked'))).toBeTruthy();
    expect(dom.screen.queryByText('The files changed outside ZPLC after the last build. Build again to see its problems.')).toBeNull();
  });

  it('Tests says what it needs when no saved workspace is linked, as a status', () => {
    open('tests');
    dom.render(<Console />);
    expect(dom.screen.getByRole('tabpanel')).toBeTruthy();
    expect(dom.screen.getAllByRole('status').length).toBeGreaterThan(0);
  });

  for (const [locale, output, problems] of [
    ['en', ['Output, 1 new', 'Output, 3 new'], [', 1 new', ', 3 new']],
    ['es', ['Salida, 1 nuevo', 'Salida, 3 nuevos'], [', 1 nuevo', ', 3 nuevos']],
  ] as const) {
    it(`names the unseen count of a tab with its plural, for 1 and for more (${locale}, UXV F-071)`, async () => {
      open('tests');
      dom.render(<Console />, { locale });
      const add = (count: number) =>
        dom.act(async () => {
          for (let n = 0; n < count; n++)
            useIDEStore.getState().addConsoleEntry({ type: 'info', message: `Line ${n}`, source: 'compiler', step: true });
          useIDEStore.setState({
            compilerMessages: Array.from({ length: useIDEStore.getState().compilerMessages.length + count }, (_, n) => ({
              type: 'error' as const,
              message: `Problem ${n}`,
              timestamp: new Date(0),
              file: 'src/main.st',
              line: n + 1,
              column: 1,
            })),
          });
        });
      await add(1);
      expect(document.getElementById('console-tab-output')?.getAttribute('aria-label')).toBe(output[0]);
      expect(document.getElementById('console-tab-problems')?.getAttribute('aria-label')).toEndWith(problems[0]);
      await add(2);
      expect(document.getElementById('console-tab-output')?.getAttribute('aria-label')).toBe(output[1]);
      expect(document.getElementById('console-tab-problems')?.getAttribute('aria-label')).toEndWith(problems[1]);
    });
  }

  it('Trace opens a tab panel that is labelled by its tab', () => {
    open('trace');
    dom.render(<Console />);
    expect(document.getElementById('console-tab-trace')?.getAttribute('aria-selected')).toBe('true');
    expect(dom.screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe('console-tab-trace');
  });
});

describe('the tabs of the results panel (SHL-003)', () => {
  const names = () => dom.screen.getAllByRole('tab').map((tab) => tab.textContent?.trim());

  it('SHL-003 the panel shows five tabs and Terminal only with a board or after the user opens it', async () => {
    try {
      open('output');
      dom.render(<Console />);
      const five = (['panel.output', 'panel.problems', 'u2Panel.testResults', 'panel.trace', 'panel.watch'] as const).map((key) =>
        dom.t(key),
      );
      expect(names().map((name) => five.find((label) => name?.startsWith(label)))).toEqual(five);
      // with a board as the target the Terminal is there, and it leaves with the board
      await dom.act(async () => publishCommandState({ mode: 'hardware' }));
      expect(names()).toContain(dom.t('console.tab.terminal'));
      await dom.act(async () => publishCommandState({ mode: 'simulate' }));
      expect(names()).toHaveLength(5);
      // opened by the user (the command View > Terminal asks for its tab), it stays for the session
      await dom.act(async () => useIDEStore.getState().setActiveConsoleTab('terminal'));
      expect(document.getElementById('console-tab-terminal')?.getAttribute('aria-selected')).toBe('true');
      await dom.act(async () => useIDEStore.getState().setActiveConsoleTab('output'));
      expect(names()).toContain(dom.t('console.tab.terminal'));
      expect(names()).toHaveLength(6);
    } finally {
      resetCommandsForTest();
    }
  });
});
