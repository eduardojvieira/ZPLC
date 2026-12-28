import { afterEach, describe, expect, it } from 'bun:test';
import { setupDom, stubMonaco, stubProjectLoader } from '../../test/dom';

// GDE-003: the Guide is built from the real generated lesson index, never from a hand-typed lesson.
const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { LESSON_INDEX } = await import('../../generated/lessonIndex');
const { useAppSettings } = await import('../../store/useAppSettings');
const { useIDEStore, registerUnsavedSource } = await import('../../store/useIDEStore');
const { useLearnUi } = await import('../../learn/learnUi');
const { useLearnProgress } = await import('../../learn/progressState');
const { learnLessonCatalog } = await import('../learnLesson');
const { LearnPanel } = await import('../LearnPanel');
const { buildCourseView } = await import('../../learn/course');
const { Guide } = await import('./Guide');
const { GuideStages } = await import('./GuideStages');
const { useAssistantEntry } = await import('../../store/useAssistantEntry');
const { useAssistantProvider, useSecondaryView } = await import('../../shell/useSelection');
const { useWorkspaceTestResult } = await import('../../shell/workspaceTestResult');
const { useProjectTests } = await import('../../projectTests/useProjectTests');
const { TestResultsTab } = await import('../TestResultsTab');
const { bindCommands } = await import('../../commands/bus');
const { translate } = await import('../../i18n/translate');
const { alternativePairs } = await import('../../learn/lessonSiblings');

const lessonEntry = LESSON_INDEX.lessons.find((entry) => entry.reading) ?? LESSON_INDEX.lessons[0]!;
const lesson = learnLessonCatalog.en.find((candidate) => candidate.id === lessonEntry.id)!;

// The lesson check exists on the desktop host only; the Guide shows Check where it does.
const host = window as unknown as { electronAPI?: Record<string, unknown> };
const before = host.electronAPI;
afterEach(() => {
  host.electronAPI = before;
});

function open(withCheck = true) {
  host.electronAPI = { ...before, ...(withCheck ? { workspaceTests: { lessonCheck: async () => ({ status: 'unavailable' }) } } : {}) };
  dom.patchStore(useAppSettings, {
    settings: { ...useAppSettings.getState().settings, unlockAllLessons: true, hideSolutions: false },
  } as never);
  dom.patchStore(useLearnProgress, { document: null, loaded: true, failed: false } as never);
  dom.patchStore(useLearnUi, {
    selected: lesson.id,
    stage: null,
    starting: false,
    workspace: { lessonId: lesson.id, session: useIDEStore.getState().projectSession },
  } as never);
}

const hardwareEntry = LESSON_INDEX.lessons.find((entry) => entry.hardware)!;
const hardwareLesson = learnLessonCatalog.en.find((candidate) => candidate.id === hardwareEntry.id)!;

function passed(id: string) {
  dom.patchStore(useLearnProgress, {
    document: {
      schemaVersion: 2,
      last: null,
      lessons: {
        [id]: { state: 'passed', grade: null, passedAt: null, startedAt: null, hintsShown: [], solutionShown: false, hardware: null },
      },
    },
  } as never);
}

describe('The Guide and an unsaved plant scene (FLW-005)', () => {
  it('FLW-005 restoring the starter names the edited scenes that are lost, and nothing when none is unsaved', async () => {
    open();
    const { user } = dom.render(<Guide />);
    const ask = async () => {
      await user.click(document.querySelector<HTMLElement>('[data-learn-reset]')!);
      return dom.screen.getByRole('alertdialog').textContent!;
    };
    const lost = dom.t('learn.reset.scenes', { names: 'Probe floor' });
    const clean = await ask();
    expect(clean).toContain(dom.t('learn.reset.description'));
    expect(clean).not.toContain(dom.t('learn.reset.scenes', { names: '' }).slice(0, 20));
    await user.click(dom.screen.getByRole('button', { name: dom.t('learn.reset.cancel') }));
    const leave = registerUnsavedSource({ has: () => true, names: () => ['Probe floor'], discard: () => undefined });
    try {
      const text = await ask();
      expect(text).toContain(dom.t('learn.reset.description'));
      expect(text).toContain(lost);
    } finally {
      leave();
    }
  });
});

describe('The Guide (GDE-003)', () => {
  it('GDE-003 the Guide shows the title, the position, one stage with Back and Next, the hints and an action bar', async () => {
    open();
    const { user } = dom.render(<Guide />);
    expect(dom.screen.getByRole('heading', { level: 2, name: lesson.title })).toBeTruthy();
    expect(document.querySelector('[data-guide-position]')!.textContent).toMatch(/^Lesson \d+ of \d+/);
    // one stage at a time
    expect(document.querySelectorAll('[data-guide-stage]')).toHaveLength(1);
    expect(dom.screen.getByText(lesson.stages[0]!.title)).toBeTruthy();
    expect((dom.screen.getByRole('button', { name: dom.t('u3Guide.back') }) as HTMLButtonElement).disabled).toBe(true);
    if (lesson.stages.length > 1) {
      await user.click(dom.screen.getByRole('button', { name: dom.t('u3Guide.next') }));
      expect(dom.screen.getByText(lesson.stages[1]!.title)).toBeTruthy();
      expect(document.querySelectorAll('[data-guide-stage]')).toHaveLength(1);
    }
    expect(dom.screen.getByRole('region', { name: dom.t('learn.hints') })).toBeTruthy();
    expect(document.querySelector('[data-guide-actions]')).not.toBeNull();
  });

  it('the title block of the Guide is not an unnamed header landmark', () => {
    open();
    dom.render(<Guide />);
    expect(document.querySelector('[data-guide-position]')!.closest('header')).toBeNull();
  });

  it('GDE-003 the action bar is the last element and Check is the first control in it', () => {
    open();
    const { container } = dom.render(<Guide />);
    const bar = document.querySelector('[data-guide-actions]')!;
    const root = container.firstElementChild!;
    expect(root.lastElementChild).toBe(bar);
    const controls = [...bar.querySelectorAll('button')];
    expect(controls[0]!.hasAttribute('data-learn-check')).toBe(true);
    const order = ['data-learn-check', 'data-learn-reset', 'data-learn-read-again', 'data-learn-show-solution'];
    const at = order.map((name) => controls.findIndex((control) => control.hasAttribute(name)));
    expect(at).toEqual([0, 1, 2, 3]);
  });

  it('GDE-002 the Guide contains no list of lessons', () => {
    open();
    dom.render(<Guide />);
    expect(document.querySelector('[data-learn-lesson-button]')).toBeNull();
    expect(dom.screen.queryByRole('group', { name: dom.t('learn.lesson') })).toBeNull();
  });

  it('PLT-013 the grade states and the data-learn attributes of 2.0 are unchanged', () => {
    open();
    const names = (root: ParentNode) =>
      new Set(
        [...root.querySelectorAll('*')].flatMap((element) => element.getAttributeNames().filter((name) => name.startsWith('data-learn-'))),
      );
    const panel = dom.render(<LearnPanel />);
    const old = names(document);
    const oldGrade = document.querySelector('[data-learn-grade]')!.getAttribute('data-learn-grade');
    panel.unmount();
    dom.render(<Guide />);
    const now = names(document);
    for (const name of [
      'data-learn-grade',
      'data-learn-check',
      'data-learn-check-status',
      'data-learn-reset',
      'data-learn-read-again',
      'data-learn-show-solution',
    ]) {
      expect(old.has(name)).toBe(true);
      expect(now.has(name)).toBe(true);
    }
    expect(document.querySelector('[data-learn-grade]')!.getAttribute('data-learn-grade')).toBe(oldGrade);
  });

  it('GDE-005 file paths and the scenario id are inside a closed disclosure and there is no language control', () => {
    open();
    dom.render(<Guide />);
    const files = document.querySelector('[data-guide-files]') as HTMLDetailsElement;
    expect(files.tagName).toBe('DETAILS');
    expect(files.open).toBe(false);
    expect(files.querySelector('summary')!.textContent).toBe(dom.t('u3Guide.files.title'));
    expect(files.textContent).toContain(lesson.sourcePath);
    expect(files.textContent).toContain(lesson.scenarioPath);
    expect(files.textContent).toContain(lesson.requiredScenario);
    // nothing of it outside the disclosure
    for (const text of [lesson.sourcePath, lesson.scenarioPath]) {
      const outside = [...document.querySelectorAll('p, span, code')].filter(
        (el) => el.textContent?.startsWith(text) && !files.contains(el),
      );
      expect(outside.map((el) => el.outerHTML.slice(0, 200))).toEqual([]);
    }
    expect(dom.screen.queryByRole('group', { name: dom.t('learn.lessonLanguage') })).toBeNull();
    expect(dom.screen.queryByRole('button', { name: 'Español' })).toBeNull();
  });

  it('GDE-008 after a pass the Guide offers the next lesson of the path', () => {
    open();
    const view = buildCourseView(LESSON_INDEX, null, { locale: 'en', unlockAll: true });
    const path = view.paths.find((candidate) => candidate.lessons.some((item) => item.id === lesson.id))!;
    const at = path.lessons.findIndex((item) => item.id === lesson.id);
    expect(at).toBeLessThan(path.lessons.length - 1);
    const next = path.lessons[at + 1]!;
    // before a pass: nothing
    const first = dom.render(<Guide />);
    expect(document.querySelector('[data-guide-next-lesson]')).toBeNull();
    first.unmount();
    passed(lesson.id);
    dom.render(<Guide />);
    const button = document.querySelector('[data-guide-next-lesson]') as HTMLButtonElement;
    expect(button.textContent).toContain(dom.t('u3Guide.nextLesson'));
    expect(button.textContent).toContain(next.title);
    expect(document.querySelector('[data-guide-actions]')!.contains(button)).toBe(true);
  });

  it('GDE-008 a next lesson that does not start says so beside the Next button', async () => {
    open();
    const view = buildCourseView(LESSON_INDEX, null, { locale: 'en', unlockAll: true });
    const path = view.paths.find((candidate) => candidate.lessons.some((item) => item.id === lesson.id))!;
    expect(path.lessons.findIndex((item) => item.id === lesson.id)).toBeLessThan(path.lessons.length - 1);
    passed(lesson.id);
    dom.patchStore(useLearnUi, { startLesson: async () => false } as never);
    dom.patchStore(useIDEStore, { projectOpenError: 'Did not open.' } as never);
    const host = window as unknown as Record<string, unknown>;
    host.showDirectoryPicker = () => undefined;
    try {
      const { user } = dom.render(<Guide />);
      const button = document.querySelector<HTMLButtonElement>('[data-guide-next-lesson]')!;
      await user.click(button);
      const error = document.querySelector('[data-guide-actions] [data-guide-start-error]');
      expect(error?.getAttribute('role')).toBe('alert');
      expect(error?.textContent).toContain('Did not open.');
    } finally {
      delete host.showDirectoryPicker;
    }
  });

  it('GDE-008 the last lesson of a path offers nothing after a pass', () => {
    const view = buildCourseView(LESSON_INDEX, null, { locale: 'en', unlockAll: true });
    const path = view.paths[0]!;
    const final = path.lessons[path.lessons.length - 1]!;
    open();
    dom.patchStore(useLearnUi, { selected: final.id, workspace: null } as never);
    passed(final.id);
    dom.render(<Guide />);
    expect(document.querySelector('[data-guide-next-lesson]')).toBeNull();
  });

  it('GDE-009 the board track is closed until opened and shows the connection indicator', async () => {
    open();
    dom.patchStore(useLearnUi, { selected: hardwareLesson.id, workspace: null } as never);
    const { user } = dom.render(<Guide />);
    const board = document.querySelector('[data-guide-board]') as HTMLDetailsElement;
    expect(board.tagName).toBe('DETAILS');
    expect(board.open).toBe(false);
    expect(board.querySelector('summary [data-connection]')).not.toBeNull();
    expect(board.querySelector('[data-learn-board-lesson]')).not.toBeNull();
    await user.click(board.querySelector('summary')!);
    expect(board.open).toBe(true);
  });

  it('GDE-009 a lesson without a board track has no board section', () => {
    open();
    dom.render(<Guide />);
    if (!lessonEntry.hardware) expect(document.querySelector('[data-guide-board]')).toBeNull();
  });
});

describe('With solutions hidden the last hint is hidden too (CRS-017)', () => {
  const hintTexts = () =>
    [...dom.screen.getByRole('region', { name: dom.t('learn.hints') }).querySelectorAll('details p')].map((p) => p.textContent);
  const hide = (hideSolutions: boolean) =>
    dom.patchStore(useAppSettings, { settings: { ...useAppSettings.getState().settings, hideSolutions } } as never);

  it('CRS-017 hidden: every hint but the last, and the solutions-hidden notice', () => {
    open();
    hide(true);
    dom.render(<Guide />);
    expect(hintTexts()).toEqual(lesson.hints.slice(0, -1));
    expect(document.querySelector('[data-learn-solutions-hidden]')).not.toBeNull();
  });

  it('CRS-017 shown: every hint, as before', () => {
    open();
    hide(false);
    dom.render(<Guide />);
    expect(hintTexts()).toEqual([...lesson.hints]);
    expect(document.querySelector('[data-learn-solutions-hidden]')).toBeNull();
  });

  it('CRS-017 the assistant context gives the same hints as the Guide, in both states', async () => {
    const { buildProjectContext } = await import('../../ai/projectContext');
    const context = (solutionsHidden: boolean) =>
      buildProjectContext({ lesson: { manifest: lessonEntry, text: lessonEntry.text.en } }, { solutionsHidden }).lesson!.hints.map(
        (hint) => hint.text,
      );
    for (const hidden of [true, false]) {
      open();
      hide(hidden);
      const { unmount } = dom.render(<Guide />);
      expect(hintTexts()).toEqual(context(hidden));
      unmount();
    }
  });
});

describe('The Guide asks the Assistant for a hint (AIX-003)', () => {
  it('AIX-003 the hint button opens the Assistant in ask mode with the lesson, and is not offered without a provider', async () => {
    open();
    dom.patchStore(useAssistantProvider, { available: false });
    const first = dom.render(<Guide />);
    expect(first.queryByRole('button', { name: dom.t('assistant.askHint') })).toBeNull();
    first.unmount();
    dom.patchStore(useAssistantProvider, { available: true });
    const view = dom.render(<Guide />);
    await view.user.click(view.getByRole('button', { name: dom.t('assistant.askHint') }));
    const pending = useAssistantEntry.getState().pending;
    expect(pending?.mode).toBe('ask');
    expect(pending?.context.fields.lessonContext).toEqual({ lessonId: lesson.id });
    useAssistantEntry.getState().take();
    // the stage the learner has open goes with the question (AIX-002)
    await view.user.click(view.getByRole('button', { name: dom.t('u3Guide.jump', { n: 3 }) }));
    await view.user.click(view.getByRole('button', { name: dom.t('assistant.askHint') }));
    expect(useAssistantEntry.getState().pending?.context.fields.lessonContext).toEqual({ lessonId: lesson.id });
    useAssistantEntry.getState().take();
  });
});

describe('Check is one action from the Guide (GDE-004)', () => {
  const HASH = 'a'.repeat(64);
  const record = (failed: boolean, target = lesson) => ({
    schemaVersion: 1,
    lessonId: target.id,
    lessonVersion: 1,
    track: 'simulation',
    scenarioId: target.requiredScenario,
    scenarioSha256: HASH,
    programSha256: HASH,
    runtimeVersion: '2.1.0',
    time: '2026-11-20T12:00:00.000Z',
    result: failed ? 'failed' : 'passed',
    assertions: { total: 2, passed: failed ? 1 : 2 },
    failedAssertions: failed ? [{ index: 0, kind: 'AT', atMs: 1200, expected: { Q: true }, observed: { Q: false }, trace: null }] : [],
  });
  const modified = { id: 'f1', path: 'src/main.st', name: 'main.st', language: 'ST', content: 'x', isModified: true, diskContent: 'y' };
  let calls: string[];
  let requests: unknown[];
  let tabSpy: string[];

  /** A project with one unsaved document, a host whose lesson check answers `answer`, and a spy on the Tests surface. */
  function openProject(answer: unknown, target = lesson) {
    calls = [];
    requests = [];
    tabSpy = [];
    host.electronAPI = {
      ...before,
      workspaceTests: {
        cancel: async () => undefined,
        lessonCheck: async (request: unknown) => {
          calls.push('check');
          requests.push(request);
          return answer;
        },
      },
    };
    dom.patchStore(useAppSettings, {
      settings: { ...useAppSettings.getState().settings, unlockAllLessons: true, hideSolutions: false, saveBeforeRun: 'always' },
    } as never);
    dom.patchStore(useLearnProgress, { document: null, loaded: true, failed: false, recordGrade: async () => true } as never);
    dom.patchStore(useLearnUi, {
      selected: target.id,
      starting: false,
      workspace: { lessonId: target.id, session: useIDEStore.getState().projectSession },
    } as never);
    dom.patchStore(useIDEStore, {
      isProjectOpen: true,
      workspaceScenarioLink: { workspaceId: 'w', projectSession: useIDEStore.getState().projectSession },
      loadedFiles: new Map([['f1', { ...modified } as never]]),
      activeConsoleTab: 'output',
      saveAllFiles: async () => {
        calls.push('save');
        useIDEStore.setState({ loadedFiles: new Map([['f1', { ...modified, isModified: false } as never]]) });
      },
      setActiveConsoleTab: (tab: string) => tabSpy.push(tab),
    } as never);
  }

  it('GDE-004 Check saves, builds, runs the reference scenario and shows the verdict, results panel closed', async () => {
    openProject({ ok: true, record: record(false) });
    const view = dom.render(<Guide />);
    const check = document.querySelector<HTMLButtonElement>('[data-learn-check]')!;
    expect(check.disabled).toBe(false);
    await view.user.click(check);
    await dom.waitFor(() => expect(document.querySelector('[data-learn-grade]')!.getAttribute('data-learn-grade')).toBe('passed'));
    expect(calls).toEqual(['save', 'check']);
    expect(document.querySelector('[data-test-verdict-sentence]')).not.toBeNull();
    expect(useIDEStore.getState().activeConsoleTab).toBe('output');
  });

  it('GDE-004 a failed expectation is named with its time', async () => {
    openProject({ ok: true, record: record(true) });
    const view = dom.render(<Guide />);
    await view.user.click(document.querySelector('[data-learn-check]')!);
    await dom.waitFor(() => expect(document.querySelector('[data-learn-failures]')).not.toBeNull());
    expect(document.querySelector('[data-learn-failures]')!.textContent).toContain('1200 ms');
    expect(document.querySelector('[data-learn-failures]')!.textContent).toContain('expected');
  });

  it('GDE-004 Check never opens the Tests surface', async () => {
    openProject({ ok: true, record: record(true) });
    const view = dom.render(<Guide />);
    await view.user.click(document.querySelector('[data-learn-check]')!);
    await dom.waitFor(() => expect(document.querySelector('[data-learn-grade]')!.getAttribute('data-learn-grade')).toBe('failed'));
    expect(tabSpy).toEqual([]);
  });

  it('GDE-004 a refusal is a message in the Guide that says where the Check stopped, and nothing is run', async () => {
    openProject({ ok: true, record: record(false) });
    dom.patchStore(useAppSettings, { settings: { ...useAppSettings.getState().settings, saveBeforeRun: 'ask' } } as never);
    const { mountConfirmHost, answerConfirmation, currentConfirmation } = await import('../../store/actionConfirm');
    const unmount = mountConfirmHost();
    const view = dom.render(<Guide />);
    const click = view.user.click(document.querySelector('[data-learn-check]')!);
    await dom.waitFor(() => expect(currentConfirmation()).not.toBeNull());
    dom.act(() => answerConfirmation(false));
    await click;
    unmount();
    await dom.waitFor(() =>
      expect(document.querySelector('[data-learn-check-status]')!.textContent).toBe(dom.t('u3Guide.check.cancelled')),
    );
    expect(calls).toEqual([]);
    expect(tabSpy).toEqual([]);
  });

  it('LRN-022 only the reference scenario of the lesson grades: the request names the lesson and nothing of the workspace', async () => {
    openProject({ ok: true, record: record(false) });
    const view = dom.render(<Guide />);
    await view.user.click(document.querySelector('[data-learn-check]')!);
    await dom.waitFor(() => expect(requests).toHaveLength(1));
    // the shown-project bridge adds the folder id; the learner's side names no scenario
    expect(Object.keys(requests[0] as object).sort()).toEqual(['lessonId', 'rootId', 'workspaceId']);
    expect(requests[0]).toMatchObject({ workspaceId: 'w', lessonId: lesson.id });
  });

  it('GDE-004 the learn.check command runs the same function as the button', async () => {
    openProject({ ok: true, record: record(false) });
    const { runCommand } = await import('../../commands/bus');
    dom.render(<Guide />);
    expect(runCommand('learn.check')).toBe('ran');
    await dom.waitFor(() => expect(calls).toEqual(['save', 'check']));
  });

  it('GDE-004 a scene lesson is graded on a plant fact: the failure names the fact and its time', async () => {
    const entry = LESSON_INDEX.lessons.find((candidate) => candidate.scene)!;
    const sceneLesson = learnLessonCatalog.en.find((candidate) => candidate.id === entry.id)!;
    const expectations = JSON.parse(entry.scenario.canonical).expectations as Array<{
      condition: Record<string, unknown>;
      withinMs?: number;
    }>;
    const index = expectations.findIndex((expectation) => Object.keys(expectation.condition).some((key) => key.startsWith('fact:')));
    const fact = Object.keys(expectations[index]!.condition).find((key) => key.startsWith('fact:'))!;
    const failed = record(true, sceneLesson);
    failed.failedAssertions = [
      {
        index,
        kind: 'EVENTUALLY',
        atMs: expectations[index]!.withinMs ?? 8000,
        expected: { [fact]: true },
        observed: { [fact]: false },
        trace: null,
      },
    ] as never;
    openProject({ ok: true, record: failed }, sceneLesson);
    const view = dom.render(<Guide />);
    await view.user.click(document.querySelector('[data-learn-check]')!);
    await dom.waitFor(() => expect(document.querySelector('[data-learn-failures]')).not.toBeNull());
    expect(requests[0]).toMatchObject({ lessonId: entry.id });
    const text = document.querySelector('[data-learn-failures]')!.textContent!;
    expect(text).toContain(fact);
    expect(text).toContain(`${failed.failedAssertions[0]!.atMs} ms`);
  });

  describe('the Windows limit of the simulator communication (known limit of 2.1.0)', () => {
    const COMM = 'modbus-coil-fbd';
    const NO_COMM = lesson.id;
    function openOn(platform: string, id: string) {
      open();
      host.electronAPI = { ...host.electronAPI, platform };
      dom.patchStore(useLearnUi, { selected: id, workspace: { lessonId: id, session: useIDEStore.getState().projectSession } } as never);
      dom.render(<Guide />);
    }
    it('shows the notice on win32 for a lesson that needs Modbus, MQTT, the loopback or the device link', () => {
      openOn('win32', COMM);
      const notice = document.querySelector('[data-guide-comm-limit]');
      expect(notice).not.toBeNull();
      expect(notice!.textContent).toContain('Windows');
    });
    it.each(['linux', 'darwin'])('does not show the notice on %s for that lesson', (platform) => {
      openOn(platform, COMM);
      expect(document.querySelector('[data-guide-comm-limit]')).toBeNull();
    });
    it('does not show the notice on win32 for a lesson that needs no communication', () => {
      openOn('win32', NO_COMM);
      expect(document.querySelector('[data-guide-comm-limit]')).toBeNull();
    });
  });
});

describe('Reflect is listed but locked until a pass or the solution (CRS-017)', () => {
  const last = lesson.stages.length;
  const reflect = () => dom.screen.getByRole('button', { name: new RegExp(`^${dom.t('u3Guide.jump', { n: last })}`) }) as HTMLButtonElement;
  const title = () => document.querySelector('[data-guide-stage] h3')!.textContent;
  const reflectTitle = lesson.stages[last - 1]!.title;
  const text = () => dom.t('u3Guide.reflectLocked', { stage: reflectTitle });

  it('CRS-017 locked with no pass and no solution: the list says what opens it; jump and Next refuse it', async () => {
    open();
    const { user } = dom.render(<Guide />);
    expect(reflect().getAttribute('aria-disabled')).toBe('true');
    expect(reflect().textContent).toBe(String(last));
    expect(reflect().querySelector('svg')).not.toBeNull();
    expect(document.getElementById(reflect().getAttribute('aria-describedby')!)!.textContent).toBe(text());
    reflect().focus();
    expect(document.activeElement).toBe(reflect());
    await user.click(reflect());
    expect(title()).toBe(lesson.stages[0]!.title);
    const next = dom.screen.getByRole('button', { name: dom.t('u3Guide.next') }) as HTMLButtonElement;
    for (let i = 0; i < last + 2; i++) if (!next.disabled) await user.click(next);
    expect(title()).toBe(lesson.stages[last - 2]!.title);
    expect(next.disabled).toBe(true);
    expect(dom.screen.queryByText(reflectTitle, { selector: 'h3' })).toBeNull();
  });

  it('CRS-017 opens after a pass, in the same session and after a remount', async () => {
    open();
    const first = dom.render(<Guide />);
    expect(reflect().getAttribute('aria-disabled')).toBe('true');
    passed(lesson.id);
    await dom.waitFor(() => expect(reflect().getAttribute('aria-disabled')).toBeNull());
    await first.user.click(reflect());
    expect(title()).toBe(reflectTitle);
    first.unmount();
    dom.render(<Guide />);
    expect(reflect().getAttribute('aria-disabled')).toBeNull();
  });

  it('CRS-017 opens after choosing to see the solution, and stays open after a remount', async () => {
    open();
    const first = dom.render(<Guide />);
    expect(reflect().getAttribute('aria-disabled')).toBe('true');
    await first.user.click(dom.screen.getByRole('button', { name: dom.t('u3Guide.solution') }));
    await first.user.click(dom.screen.getByRole('button', { name: dom.t('learn.solution.action') }));
    await dom.waitFor(() => expect(reflect().getAttribute('aria-disabled')).toBeNull());
    await first.user.click(reflect());
    expect(title()).toBe(reflectTitle);
    dom.patchStore(useLearnProgress, {
      document: {
        schemaVersion: 2,
        last: null,
        lessons: {
          [lesson.id]: {
            state: 'started',
            grade: null,
            passedAt: null,
            startedAt: null,
            hintsShown: [],
            solutionShown: true,
            hardware: null,
          },
        },
      },
    } as never);
    first.unmount();
    dom.render(<Guide />);
    expect(reflect().getAttribute('aria-disabled')).toBeNull();
  });
});

describe('Reflect is found by its stage key (CRS-017)', () => {
  const stage = (key: string) => ({ key, title: `T-${key}`, body: `B-${key}`, checkpoint: `C-${key}` });
  const jump = (n: number) => dom.screen.getByRole('button', { name: new RegExp(`^${dom.t('u3Guide.jump', { n })}`) }) as HTMLButtonElement;
  const title = () => document.querySelector('[data-guide-stage] h3')!.textContent;

  it('CRS-017 a stage after Reflect: only Reflect is locked; Next stops before it and the later stage is jumpable', async () => {
    const stages = ['objective', 'reflect', 'extra'].map(stage);
    const { user } = dom.render(<GuideStages stages={stages} reflectOpen={false} />);
    expect(jump(1).getAttribute('aria-disabled')).toBeNull();
    expect(jump(2).getAttribute('aria-disabled')).toBe('true');
    expect(jump(3).getAttribute('aria-disabled')).toBeNull();
    const next = dom.screen.getByRole('button', { name: dom.t('u3Guide.next') }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    await user.click(jump(3));
    expect(title()).toBe('T-extra');
    const back = dom.screen.getByRole('button', { name: dom.t('u3Guide.back') }) as HTMLButtonElement;
    await user.click(back);
    expect(title()).toBe('T-objective');
  });

  it('CRS-017 with Reflect open, Next walks through Reflect to the later stage', async () => {
    const stages = ['objective', 'reflect', 'extra'].map(stage);
    const { user } = dom.render(<GuideStages stages={stages} reflectOpen />);
    const next = dom.screen.getByRole('button', { name: dom.t('u3Guide.next') });
    await user.click(next);
    expect(title()).toBe('T-reflect');
    await user.click(next);
    expect(title()).toBe('T-extra');
  });

  it('CRS-017 a lesson without Reflect locks nothing', () => {
    dom.render(<GuideStages stages={['objective', 'run'].map(stage)} reflectOpen={false} />);
    expect(document.querySelector('[data-guide-stage-locked]')).toBeNull();
    expect(jump(2).getAttribute('aria-disabled')).toBeNull();
  });
});

describe('The fault of the lesson is shown from the Edit stage on (CR-02)', () => {
  const stage = (n: number) => dom.screen.getByRole('button', { name: dom.t('u3Guide.jump', { n }) });
  const times = () => document.body.textContent!.split(lesson.faultCases.join(' ')).length - 1;

  it('CR-02 Objective and Predict do not say what the learner has to find; Edit and the stages after it say it once', async () => {
    open();
    const { user } = dom.render(<Guide />);
    const edit = lesson.stageKeys.indexOf('edit');
    expect(edit).toBeGreaterThan(0);
    for (const [index, key] of lesson.stageKeys.entries()) {
      if (key === 'reflect') continue; // locked until a pass
      await user.click(stage(index + 1));
      expect({ key, times: times() }).toEqual({ key, times: index >= edit ? 1 : 0 });
    }
  });
});

describe('JRN-008 Check from the Guide publishes its run to Test results', () => {
  const HASH = 'a'.repeat(64);
  const record = (failed: boolean) => ({
    schemaVersion: 1,
    lessonId: lesson.id,
    lessonVersion: lessonEntry.version,
    track: 'simulation',
    scenarioId: lesson.requiredScenario,
    scenarioSha256: HASH,
    programSha256: HASH,
    runtimeVersion: '1.0.0',
    time: '2026-10-10T12:00:00.000Z',
    result: failed ? 'failed' : 'passed',
    assertions: { total: 1, passed: failed ? 0 : 1 },
    failedAssertions: failed
      ? [{ index: 0, kind: 'AT', atMs: 500, expected: { 'FirstBlink.Lamp': true }, observed: { 'FirstBlink.Lamp': false }, trace: null }]
      : [],
  });

  function sampleTestResult(failed: boolean) {
    const trace = [
      { atMs: 0, outputs: { 'FirstBlink.Lamp': false } },
      { atMs: 500, outputs: { 'FirstBlink.Lamp': !failed } },
    ];
    const traceSha256 = HASH;
    const zplcSha256 = 'b'.repeat(64);
    const artifacts = [
      { kind: 'zplc', sha256: zplcSha256, byteLength: 64 },
      { kind: 'trace', sha256: traceSha256, byteLength: 128 },
    ];
    const preview = {
      schemaVersion: 1,
      backend: 'native-posix',
      mode: 'logical-cyclic-task-set-scan',
      traceEvidenceSha256: traceSha256,
      totalScenarioCount: 1,
      scenarios: [
        {
          id: lesson.requiredScenario,
          path: lesson.scenarioPath,
          passed: !failed,
          totalSamples: trace.length,
          totalSignals: 1,
          totalAssertions: 1,
          truncated: false,
          assertions: failed
            ? [{ kind: 'AT', passed: false, atMs: 500, index: 0, checks: [{ signal: 'FirstBlink.Lamp', expected: true, observed: false }] }]
            : [{ kind: 'AT', passed: true, atMs: 500 }],
          samples: trace,
        },
      ],
    };
    return failed
      ? {
          ok: false,
          evidence: {
            schemaVersion: 1,
            operation: 'scenario-run',
            outcome: 'failed',
            diagnostics: [{ code: 'SCENARIO_ASSERTION_FAILED', message: 'A scenario assertion failed', path: lesson.scenarioPath }],
            artifacts,
          },
          preview,
        }
      : {
          ok: true,
          summary: {
            backend: 'native-posix',
            mode: 'logical-cyclic-task-set-scan',
            scenarios: [{ id: lesson.requiredScenario, path: lesson.scenarioPath, passed: true, traceSha256, traceByteLength: 128 }],
          },
          evidence: {
            schemaVersion: 1,
            operation: 'scenario-run',
            outcome: 'passed',
            diagnostics: [],
            artifacts,
          },
          preview,
        };
  }

  function setupCheck(answers: Array<() => unknown>) {
    let index = 0;
    const tabSpy: string[] = [];
    host.electronAPI = {
      ...before,
      workspaceTests: {
        cancel: async () => undefined,
        lessonCheck: async () => answers[Math.min(index++, answers.length - 1)]!(),
      },
    };
    dom.patchStore(useAppSettings, {
      settings: { ...useAppSettings.getState().settings, unlockAllLessons: true, hideSolutions: false, saveBeforeRun: 'always' },
    } as never);
    dom.patchStore(useLearnProgress, { document: null, loaded: true, failed: false, recordGrade: async () => true } as never);
    dom.patchStore(useLearnUi, {
      selected: lesson.id,
      starting: false,
      workspace: { lessonId: lesson.id, session: useIDEStore.getState().projectSession },
    } as never);
    dom.patchStore(useWorkspaceTestResult, { presentation: undefined } as never);
    dom.patchStore(useProjectTests, { records: {} } as never);
    dom.patchStore(useIDEStore, {
      isProjectOpen: true,
      workspaceScenarioLink: { workspaceId: 'w', projectSession: useIDEStore.getState().projectSession },
      loadedFiles: new Map(),
      activeConsoleTab: 'output',
      setActiveConsoleTab: (tab: string) => tabSpy.push(tab),
    } as never);
    return tabSpy;
  }

  it('publishes failed and passed Check runs to the store and TestResultsTab without switching surface', async () => {
    const tabSpy = setupCheck([
      () => ({ ok: true, record: record(true), testResult: sampleTestResult(true) }),
      () => ({ ok: true, record: record(false), testResult: sampleTestResult(false) }),
    ]);
    const view = dom.render(<Guide />);

    // 1. Failed Check publishes to store & TestResultsTab, keeps surface unchanged
    await view.user.click(document.querySelector('[data-learn-check]')!);
    await dom.waitFor(() => expect(document.querySelector('[data-learn-grade]')!.getAttribute('data-learn-grade')).toBe('failed'));
    expect(tabSpy).toEqual([]);
    expect(useIDEStore.getState().activeConsoleTab).toBe('output');
    expect(useWorkspaceTestResult.getState().presentation?.kind).toBe('assertion-failed');
    expect(useProjectTests.getState().records[lesson.scenarioPath]?.status).toBe('failed');

    // Render TestResultsTab and verify failed verdict + Scenario evidence table
    const resultsView = dom.render(<TestResultsTab workspaceScenarioLink={null} canonicalWorkspaceBuildEvidence={null} />);
    expect(resultsView.container.textContent).toContain(lesson.requiredScenario);
    expect(resultsView.container.textContent).toContain(dom.t('console.scenarioEvidenceRecordedTest'));
    expect(resultsView.container.textContent).toContain('FirstBlink.Lamp');
    // the Guide announced it: the results panel is not a second live region for the same result
    expect(resultsView.container.querySelector('[data-test-verdict-sentence]')!.hasAttribute('role')).toBe(false);
    resultsView.unmount();

    // 2. Passed Check replaces the previous failed run
    await view.user.click(document.querySelector('[data-learn-check]')!);
    await dom.waitFor(() => expect(document.querySelector('[data-learn-grade]')!.getAttribute('data-learn-grade')).toBe('passed'));
    expect(tabSpy).toEqual([]);
    expect(useWorkspaceTestResult.getState().presentation?.kind).toBe('passed');
    expect(useProjectTests.getState().records[lesson.scenarioPath]?.status).toBe('passed');

    // 3. Changing sources marks the published run older than sources
    dom.act(() => {
      useIDEStore.setState({ compilerRunId: useIDEStore.getState().compilerRunId + 1 });
    });
    expect(useWorkspaceTestResult.getState().presentation).toBeUndefined();
    const staleView = dom.render(<TestResultsTab workspaceScenarioLink={null} canonicalWorkspaceBuildEvidence={null} />);
    expect(staleView.container.querySelector('[data-test-older]')).not.toBeNull();
    staleView.unmount();

    // 4. Changing projectSession (closing project / leaving lesson) clears it
    dom.act(() => {
      useIDEStore.setState({ projectSession: useIDEStore.getState().projectSession + 1 });
    });
    const clearedView = dom.render(<TestResultsTab workspaceScenarioLink={null} canonicalWorkspaceBuildEvidence={null} />);
    expect(clearedView.container.querySelector('[data-test-results]')).toBeNull();
    clearedView.unmount();
  });

  it('names the Test results tab and evidence section in English and Spanish, and offers a button to open Test results', async () => {
    const tabSpy = setupCheck([() => ({ ok: true, record: record(true), testResult: sampleTestResult(true) })]);
    const unbind = bindCommands({ 'view.testResults': () => useIDEStore.getState().setActiveConsoleTab('tests') });
    try {
      const view = dom.render(<Guide />);
      await view.user.click(document.querySelector('[data-learn-check]')!);
      await dom.waitFor(() => expect(document.querySelector('[data-learn-grade]')!.getAttribute('data-learn-grade')).toBe('failed'));

      const enText = document.querySelector('[data-learn-grade]')!.textContent ?? '';
      expect(enText).toContain(translate('en', 'u2Panel.testResults'));
      expect(enText).toContain(translate('en', 'console.scenarioEvidenceRecordedTest'));

      dom.act(() => useAppSettings.getState().update({ language: 'es' }));
      await dom.waitFor(() => {
        const esText = document.querySelector('[data-learn-grade]')!.textContent ?? '';
        expect(esText).toContain(translate('es', 'u2Panel.testResults'));
        expect(esText).toContain(translate('es', 'console.scenarioEvidenceRecordedTest'));
      });
      dom.act(() => useAppSettings.getState().update({ language: 'en' }));

      const openBtn = document.querySelector<HTMLButtonElement>('[data-learn-open-test-results]');
      expect(openBtn).not.toBeNull();
      await view.user.click(openBtn!);
      expect(tabSpy).toEqual(['tests']);
    } finally {
      unbind();
    }
  });
});

describe('The lesson counter of the Guide is the course counter of the Learn home (M7-K5)', () => {
  const counter = () => document.querySelector(`[aria-label="${dom.t('learn.lessonProgress')}"]`)!.textContent!;
  const home = (document: Parameters<typeof buildCourseView>[1]) =>
    buildCourseView(LESSON_INDEX, document, { locale: 'en', unlockAll: true });
  const pair = alternativePairs(LESSON_INDEX)[0]!;

  it('M7-K5 with nothing passed the Guide and the panel count the total of the Learn home, an alternative pair once', () => {
    open();
    const { total } = home(null);
    expect(total).toBeLessThan(LESSON_INDEX.lessons.length);
    const panel = dom.render(<LearnPanel />);
    expect(counter()).toContain(`0/${total}`);
    panel.unmount();
    dom.render(<Guide />);
    expect(counter()).toContain(`0/${total}`);
  });

  it('M7-K5 both siblings of an alternative pair passed count as one passed lesson, as the home counts them', () => {
    open();
    const entry = { state: 'passed', grade: null, passedAt: null, startedAt: null, hintsShown: [], solutionShown: false, hardware: null };
    const progress = { schemaVersion: 2, last: null, lessons: { [pair[0]]: entry, [pair[1]]: entry } };
    dom.patchStore(useLearnProgress, { document: progress } as never);
    const { passed, total } = home(progress as never);
    expect(passed).toBe(1);
    dom.render(<Guide />);
    expect(counter()).toContain(`1/${total}`);
  });

  it('a single passed lesson still counts as one in the Guide', () => {
    open();
    passed(lesson.id);
    dom.render(<Guide />);
    expect(counter()).toContain(`1/${home(useLearnProgress.getState().document).total}`);
  });
});

describe('The Guide keeps the lesson and stage open for the assistant and MCP (AIX-002)', () => {
  it(
    'reports the first stage on open, each stage change and another lesson, and keeps it when the Guide gives way to the Assistant and ' +
      'then the Inspector',
    async () => {
      open();
      const reports: unknown[] = [];
      let cleared = 0;
      host.electronAPI = {
        ...host.electronAPI,
        lessonStage: {
          report: async (stage: unknown) => {
            reports.push(stage);
            return null;
          },
          clear: async () => {
            cleared += 1;
            return null;
          },
        },
      };
      const { unmount } = dom.render(<Guide />);
      await dom.waitFor(() => expect(reports.at(-1)).toEqual({ lessonId: lesson.id, stage: lesson.stageKeys[0] }));
      await dom.act(async () => {
        dom.screen.getByRole('button', { name: dom.t('u3Guide.next') }).click();
      });
      await dom.waitFor(() => expect(reports.at(-1)).toEqual({ lessonId: lesson.id, stage: lesson.stageKeys[1] }));
      const other = learnLessonCatalog.en.find((candidate) => candidate.id !== lesson.id)!;
      await dom.act(async () => {
        dom.patchStore(useLearnUi, { selected: other.id, stage: null } as never);
      });
      await dom.waitFor(() => expect(reports.at(-1)).toEqual({ lessonId: other.id, stage: other.stageKeys[0] }));
      await dom.act(async () => {
        useSecondaryView.setState({ choice: { view: 'assistant', lesson: useLearnUi.getState().workspace } });
      });
      unmount();
      await dom.act(async () => {
        useSecondaryView.getState().show('inspector');
      });
      await dom.settle();
      expect(cleared).toBe(0);
      const again = dom.render(<Guide />);
      await dom.waitFor(() => expect(reports.length).toBeGreaterThanOrEqual(4));
      again.unmount();
      expect(cleared).toBe(0);
    },
  );
});
