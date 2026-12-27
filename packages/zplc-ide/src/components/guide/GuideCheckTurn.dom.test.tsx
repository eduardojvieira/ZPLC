// The main process does one build, test run or check at a time. Neither the Guide's Check nor Run all tests may be lost to the other:
// the second one waits, says so, and can be cancelled without ending the first. A refusal that is left says its cause in words.
import { afterAll, afterEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WORKSPACE_REFUSALS, workspaceFailure } from '../../../shared/workspaceRefusal';
import { setupDom, stubMonaco, stubProjectLoader } from '../../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { createWorkspaceTestGateway } = await import('../../../electron/workspaceTestGateway');
const { LESSON_INDEX } = await import('../../generated/lessonIndex');
const { useAppSettings } = await import('../../store/useAppSettings');
const { useIDEStore } = await import('../../store/useIDEStore');
const { useLearnUi } = await import('../../learn/learnUi');
const { lessonRefusalText } = await import('../../learn/useLessonCheck');
const { useLearnProgress } = await import('../../learn/progressState');
const { useNotifications } = await import('../../store/notifications');
const { TestsView } = await import('../../shell/TestsView');
const { useProjectTests } = await import('../../projectTests/useProjectTests');
const { entriesForLevel } = await import('../../store/consoleEntries');
const { Guide } = await import('./Guide');

const lesson = LESSON_INDEX.lessons.find((entry) => entry.id === 'first-blink-simulation')!;
const HASH = 'a'.repeat(64);
const record = {
  schemaVersion: 1,
  lessonId: lesson.id,
  lessonVersion: 1,
  track: 'simulation',
  scenarioId: lesson.scenario.id,
  scenarioSha256: HASH,
  programSha256: HASH,
  runtimeVersion: '2.1.0',
  time: '2026-11-20T12:00:00.000Z',
  result: 'passed',
  assertions: { total: 10, passed: 10 },
  failedAssertions: [],
};
const host = window as unknown as { electronAPI?: Record<string, unknown> };
const before = host.electronAPI;
// The app canonicalises the folder with the native realpath, which expands the 8.3 name a Windows temp folder has.
const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'busy-')));
afterEach(() => {
  host.electronAPI = before;
  useNotifications.getState().clear();
});
afterAll(() => rmSync(root, { recursive: true, force: true }));
const status = () => document.querySelector('[data-learn-check-status]')!.textContent;
const kind = () => document.querySelector('[data-learn-grade]')!.getAttribute('data-learn-grade');

/** The Guide over the real gateway of the main process; the test run and the check end when they are released. */
async function open(locale: 'en' | 'es' = 'en') {
  const gateway = createWorkspaceTestGateway();
  const { workspaceId } = await gateway.register(7, root);
  const errors: string[] = [];
  const tests = Promise.withResolvers<void>();
  const check = Promise.withResolvers<void>();
  const say = (channel: string, call: Promise<unknown>) =>
    call.catch((error: Error) => {
      errors.push(`${channel}: ${error.message}`);
      throw error;
    });
  const run = async () => {
    await tests.promise;
    return { ok: true };
  };
  const grade = async () => {
    await check.promise;
    return { ok: true, record };
  };
  host.electronAPI = {
    ...before,
    workspaceTests: {
      cancel: async () => {
        errors.push('cancel');
        return gateway.cancel(7);
      },
      run: () => say('run', gateway.run(7, { workspaceId }, run, root)),
      lessonCheck: () => say('lesson-check', gateway.run(7, { workspaceId }, grade, root)),
    },
  };
  const settings = { ...useAppSettings.getState().settings, unlockAllLessons: true, saveBeforeRun: 'always' };
  dom.patchStore(useAppSettings, { settings } as never);
  dom.patchStore(useLearnProgress, { document: null, loaded: true, failed: false, recordGrade: async () => true } as never);
  const session = useIDEStore.getState().projectSession;
  dom.patchStore(useLearnUi, { check: null, selected: lesson.id, starting: false, workspace: { lessonId: lesson.id, session } } as never);
  dom.patchStore(useIDEStore, { isProjectOpen: true, workspaceScenarioLink: { workspaceId, projectSession: session } } as never);
  const view = dom.render(<Guide />, { locale });
  return { view, errors, tests, check, press: () => view.user.click(document.querySelector('[data-learn-check]')!) };
}

describe('Check and Run all tests at the same time', () => {
  it('Check waits for the tests that run, says so, and gives its grade', async () => {
    const guide = await open();
    guide.check.resolve();
    const all = useProjectTests.getState().run();
    await dom.waitFor(() => expect(useProjectTests.getState().running).toBe('all'));
    await guide.press();
    await dom.waitFor(() => expect(status()).toBe(dom.t('u2Tests.waiting')));
    guide.tests.resolve();
    await all;
    await dom.waitFor(() => expect(kind()).toBe('passed'));
    expect(status()).toBe('');
    expect(guide.errors).toEqual([]);
  });

  it('Run all tests waits for the Check that runs, says so, and runs', async () => {
    const guide = await open();
    guide.tests.resolve();
    await guide.press();
    dom.render(<TestsView />);
    const all = useProjectTests.getState().run();
    await dom.waitFor(() => expect(dom.screen.getByText(dom.t('u2Tests.waiting'))).toBeTruthy());
    guide.check.resolve();
    await all;
    await dom.waitFor(() => expect(kind()).toBe('passed'));
    expect(guide.errors).toEqual([]);
    expect(dom.screen.queryByText(dom.t('u2Tests.waiting'))).toBeNull();
  });

  it('cancelling the Check that waits leaves the tests running', async () => {
    const guide = await open();
    const all = useProjectTests.getState().run();
    await dom.waitFor(() => expect(useProjectTests.getState().running).toBe('all'));
    await guide.press();
    await guide.view.user.click(await dom.screen.findByRole('button', { name: dom.t('common.cancel') }));
    await dom.waitFor(() => expect(status()).toBe(dom.t('u2Tests.unavailable.cancelled')));
    expect(guide.errors).toEqual([]);
    expect(useProjectTests.getState().running).toBe('all');
    guide.tests.resolve();
    await all;
  });

  it('cancelling the tests that wait leaves the Check running', async () => {
    const guide = await open();
    await guide.press();
    const all = useProjectTests.getState().run();
    await dom.waitFor(() => expect(useProjectTests.getState().running).toBe('all'));
    await dom.settle();
    await useProjectTests.getState().cancel();
    await all;
    expect(guide.errors).toEqual([]);
    expect(useNotifications.getState().items.find((item) => item.kind === 'tests')).toMatchObject({ status: 'cancelled' });
    guide.check.resolve();
    await dom.waitFor(() => expect(kind()).toBe('passed'));
  });
});

/** A folder that the main process owns, so that the project can be linked. */
const folder = async () => {
  const { chooseProjectFolder } = await import('../../ipc/projectFilesHandles');
  return chooseProjectFolder({ chooseFolder: async () => ({ ok: true, value: { rootId: 'root-1', name: 'blinky' } }) } as never);
};

describe('a check outlives the Guide that started it', () => {
  const button = () => document.querySelector<HTMLButtonElement>('[data-learn-check]')!;
  const said = () => useNotifications.getState().items.map((item) => item.title);

  it('the Guide closed and opened again shows the check that runs, then its verdict, and nothing says it twice', async () => {
    const guide = await open();
    await guide.press();
    guide.view.unmount();
    dom.render(<Guide />);
    expect([button().textContent, button().getAttribute('aria-disabled')]).toEqual([dom.t('interlock.checking'), 'true']);
    guide.check.resolve();
    await dom.waitFor(() => expect(kind()).toBe('passed'));
    expect(button().getAttribute('aria-disabled')).toBeNull();
    expect(said()).toEqual([]);
  });

  it('the Guide opened after the check ended shows the verdict', async () => {
    const guide = await open();
    await guide.press();
    guide.view.unmount();
    guide.check.resolve();
    await dom.settle();
    dom.render(<Guide />);
    await dom.waitFor(() => expect(kind()).toBe('passed'));
  });

  it('another lesson has no result of it and cannot be checked while it runs, and a notice says the verdict', async () => {
    const guide = await open();
    await guide.press();
    const other = LESSON_INDEX.lessons.find((entry) => entry.id !== lesson.id)!;
    await dom.act(async () => useLearnUi.setState({ selected: other.id }));
    expect([kind(), button().textContent, button().disabled]).toEqual(['not-run', dom.t('learn.check'), true]);
    expect(status()).toBe(dom.t('u3Guide.check.otherRuns'));
    guide.check.resolve();
    await dom.waitFor(() => expect(button().disabled).toBe(false));
    expect([kind(), status()]).toEqual(['not-run', '']);
    expect(said()).toEqual([dom.t('learn.grade.passed.title')]);
  });

  it('another project has no result of it', async () => {
    const guide = await open();
    await guide.press();
    const { projectSession } = useIDEStore.getState();
    await dom.act(async () => useIDEStore.setState({ projectSession: projectSession + 1 }));
    guide.check.resolve();
    await dom.settle();
    expect([kind(), status()]).toEqual(['not-run', '']);
    await dom.act(async () => useIDEStore.setState({ projectSession }));
    expect(kind()).toBe('not-run');
  });

  it('a cancel while the project is being linked stops the check, and no result comes later', async () => {
    const guide = await open();
    const link = useIDEStore.getState().workspaceScenarioLink!;
    let checks = 0;
    Object.assign(host.electronAPI!.workspaceTests as object, {
      registerProjectRoot: async () => ({ workspaceId: link.workspaceId }),
      lessonCheck: async () => ((checks += 1), { ok: true, record }),
    });
    const all = useProjectTests.getState().run();
    await dom.waitFor(() => expect(useProjectTests.getState().running).toBe('all'));
    dom.patchStore(useIDEStore, { workspaceScenarioLink: null, directoryHandle: await folder() } as never);
    await guide.press();
    await guide.view.user.click(await dom.screen.findByRole('button', { name: dom.t('common.cancel') }));
    await dom.waitFor(() => expect(status()).toBe(dom.t('u2Tests.unavailable.cancelled')));
    guide.tests.resolve();
    await all;
    await dom.settle();
    expect([checks, kind(), status()]).toEqual([0, 'unavailable', dom.t('u2Tests.unavailable.cancelled')]);
  });
});

describe('Cancel stops the check on screen and no other', () => {
  /** A check runs in the first project; the second project is open and Check is pressed there. */
  async function twoProjects() {
    const guide = await open();
    const { projectSession, workspaceScenarioLink } = useIDEStore.getState();
    const calls: string[] = [];
    const first = Promise.withResolvers<void>();
    Object.assign(host.electronAPI!.workspaceTests as object, {
      registerProjectRoot: async () => ({ workspaceId: workspaceScenarioLink!.workspaceId }),
      cancel: async () => {
        calls.push('abort');
        return { requested: true };
      },
      lessonCheck: async () => {
        calls.push('check');
        if (calls.length === 1) await first.promise;
        return { ok: true, record };
      },
    });
    await guide.press();
    const second = { projectSession: projectSession + 1, directoryHandle: await folder(), workspaceScenarioLink: null };
    dom.patchStore(useIDEStore, { projectSession, directoryHandle: null } as never);
    return { guide, calls, first, second };
  }
  const cancel = () => dom.screen.findByRole('button', { name: dom.t('common.cancel') });

  for (const linked of [false, true])
    it(`the check of the project before goes on, and the one on screen ends (${linked ? 'in its turn' : 'being linked'})`, async () => {
      const { guide, calls, first, second } = await twoProjects();
      const link = linked ? { workspaceId: crypto.randomUUID(), projectSession: second.projectSession } : null;
      await dom.act(async () => useIDEStore.setState({ ...second, workspaceScenarioLink: link } as never));
      await guide.press();
      await guide.view.user.click(await cancel());
      await dom.waitFor(() => expect(status()).toBe(dom.t('u2Tests.unavailable.cancelled')));
      first.resolve();
      await dom.settle();
      expect([calls, kind()]).toEqual([['check'], 'unavailable']);
    });
});

describe('Check with the Guide closed before it ends', () => {
  const said = () => useNotifications.getState().items.filter((item) => item.kind === 'tests');
  it('a notice says the verdict', async () => {
    const guide = await open();
    await guide.press();
    guide.view.unmount();
    guide.check.resolve();
    await dom.waitFor(() => expect(said()).toHaveLength(1));
    expect(said()).toContainEqual(expect.objectContaining({ status: 'success', title: dom.t('learn.grade.passed.title') }));
  });

  it('with the Guide open the Guide says it, and there is no notice', async () => {
    const guide = await open();
    guide.check.resolve();
    await guide.press();
    await dom.waitFor(() => expect(kind()).toBe('passed'));
    expect(said()).toEqual([]);
  });
});

describe('a check that was stopped before its grade', () => {
  for (const locale of ['en', 'es'] as const)
    it.each([
      ['TEST_TIMEOUT', 'timeout'],
      ['TEST_CANCELLED', 'cancelled'],
    ] as const)(`says in ${locale} what happened and what to do: %s`, async (code, cause) => {
      const guide = await open(locale);
      const stopped = async () => ({ ok: false, reason: 'not-graded', codes: [code] });
      Object.assign(host.electronAPI!.workspaceTests as object, { lessonCheck: stopped });
      await guide.press();
      await dom.waitFor(() => expect(status()).toBe(dom.tFor(locale)(`u2Tests.unavailable.${cause}`)));
    });
});

describe('a program that faults during the check', () => {
  it.each(['en', 'es'] as const)('R4-09 says in %s which fault, and where', async (locale) => {
    const guide = await open(locale);
    const answer = {
      ok: false,
      reason: 'not-graded',
      codes: ['RUNTIME_FAILED'],
      fault: { cause: 'endless', code: 8, unit: 'Main', line: 7 },
    };
    Object.assign(host.electronAPI!.workspaceTests as object, { lessonCheck: async () => answer });
    await guide.press();
    const { t } = { t: dom.tFor(locale) };
    const fault = `${t('fault.cause.endless')} (${t('studio.status.place', { unit: 'Main', line: 7 })})`;
    await dom.waitFor(() => expect(status()).toBe(t('fault.check', { fault })));
  });
});

describe('a program that is not joined to the lesson', () => {
  const said = async (locale: 'en' | 'es', extra: object) => {
    const guide = await open(locale);
    const answer = { ok: false, reason: 'not-graded', codes: ['SCENE_BINDING_INVALID'], ...extra };
    Object.assign(host.electronAPI!.workspaceTests as object, { lessonCheck: async () => answer });
    await guide.press();
    await dom.waitFor(() => expect(status()).toBeTruthy());
    return status();
  };
  // each cause, what the text has to name, and the step that corrects it
  const CAUSES = [
    [{ kind: 'variable', names: ['Run'], of: 'Main' }, ['Main', 'Run', 'F2'], ['Main', 'Run', 'F2']],
    [{ kind: 'program', names: ['Main'] }, ['Main', 'program'], ['Main', 'programa']],
    [{ kind: 'point', names: ['Main.Nope'] }, ['Main.Nope', 'plant map'], ['Main.Nope', 'mapa de la planta']],
    [{ kind: 'part', names: ['Belt1'] }, ['Belt1', 'Place'], ['Belt1', 'Coloque']],
    [{ kind: 'signal', names: ['Belt1.fly'] }, ['Belt1.fly', 'plant map'], ['Belt1.fly', 'mapa de la planta']],
    [{ kind: 'type', names: ['Run'], of: 'BOOL' }, ['Run', 'BOOL'], ['Run', 'BOOL']],
    [{ kind: 'output', names: ['Run'] }, ['Run', 'AT %Q'], ['Run', 'AT %Q']],
    [{ kind: 'input', names: ['Start'] }, ['Start', 'AT %I'], ['Start', 'AT %I']],
  ] as const;
  for (const [misfit, en, es] of CAUSES)
    it.each([
      ['en', en],
      ['es', es],
    ] as const)(`${misfit.kind}: says in %s what does not fit and what to do, with no code`, async (locale, words) => {
      const text = (await said(locale, { misfit }))!;
      for (const word of words) expect(text).toContain(word);
      expect(text).not.toMatch(/[A-Z]+_[A-Z]+|simula|\{/);
      // F2 takes a plain name
      if (misfit.kind === 'variable') expect(text).not.toContain('Main.Run');
    });
  it.each([
    ['en', 'SCENE_BINDING_INVALID'],
    ['es', 'SCENE_FACT_UNKNOWN'],
  ] as const)('claims in %s no cause that is not known, and shows no code', async (locale, code) => {
    expect(await said(locale, { codes: [code] })).toBe(dom.tFor(locale)('learn.refusal.scene'));
  });
});

describe('a check that the project, the simulator or the lesson stopped', () => {
  // the codes a check can end with, and what the text has to say of each
  const ENDS = [
    [['SCENE_INVALID'], 'scene.json', 'scene.json'],
    [['SCENE_MAP_INVALID', 'SCENE_MAP_INVALID'], 'plant-map.json', 'plant-map.json'],
    [['PROJECT_INVALID'], 'zplc.json', 'zplc.json'],
    [['SCENARIO_TICK_MISMATCH'], 'interval', 'intervalo'],
    [['SIMULATION_UNSUPPORTED_PROJECT'], 'interval', 'intervalo'],
    [['TEST_SCENARIO_INVALID'], 'steps of the lesson', 'pasos de la lección'],
    [['SIMULATOR_UNAVAILABLE'], 'did not start', 'no arrancó'],
    [['RUNTIME_FAILED'], 'The simulation stopped', 'La simulación se detuvo'],
    [['WORKSPACE_MISSING'], 'missing', 'falta'],
    [['WORKSPACE_SYMLINK'], 'link', 'enlace'],
    [['WORKSPACE_LIMIT'], 'too large', 'demasiado grande'],
    [['WORKSPACE_DUPLICATE_SOURCE'], 'same name', 'mismo nombre'],
    [['WORKSPACE_READ_FAILED'], 'changed', 'cambió'],
    [['A_CODE_OF_TOMORROW'], 'does not know why', 'no sabe por qué'],
    [[], 'does not know why', 'no sabe por qué'],
  ] as const;
  const end = async (locale: 'en' | 'es', codes: readonly string[], reason = 'not-graded') => {
    useIDEStore.setState({ consoleEntries: [] });
    const guide = await open(locale);
    Object.assign(host.electronAPI!.workspaceTests as object, { lessonCheck: async () => ({ ok: false, reason, codes: [...codes] }) });
    await guide.press();
    await dom.waitFor(() => expect(status()).toBeTruthy());
    return status()!;
  };
  const noCode = /[A-Z]+_[A-Z]+|not-graded|index-tampered|unknown-lesson|\{/;
  for (const [codes, en, es] of ENDS)
    it.each([
      ['en', en],
      ['es', es],
    ] as const)(`says in %s what happened, with no code: ${codes[0] ?? 'no code at all'}`, async (locale, words) => {
      const text = await end(locale, [...new Set(codes)]);
      expect(text).toContain(words);
      expect(text).not.toMatch(noCode);
      // the code is kept for whoever helps, at the detailed level of Output only
      const kept = useIDEStore.getState().consoleEntries.filter((entry) => entry.message.includes(`(${codes[0] ?? 'not-graded'}`));
      expect(kept).toHaveLength(1);
      expect(entriesForLevel(kept, 'normal')).toEqual([]);
    });
  it.each([
    ['en', 'unknown-lesson', 'your project is not the cause'],
    ['es', 'index-tampered', 'su proyecto no es la causa'],
  ] as const)('says in %s that the lesson itself is damaged: %s', async (locale, reason, words) => {
    const text = await end(locale, [], reason);
    expect(text).toContain(words);
    expect(text).not.toMatch(noCode);
  });
  it('a program that does not build is said without its codes wherever the text is shown', () => {
    const refusal = { status: 'refused', reason: 'not-graded', codes: ['UNKNOWN_IDENTIFIER'] } as const;
    expect(lessonRefusalText(refusal, dom.tFor('en'))).toBe(dom.tFor('en')('learn.grade.notBuilt.body'));
  });
});

describe('a refusal of the main process', () => {
  for (const locale of ['en', 'es'] as const)
    it.each([...WORKSPACE_REFUSALS])(`says in ${locale} why there is no result: %s`, async (code) => {
      const guide = await open(locale);
      const refuse = async () => {
        throw new Error(`Error invoking remote method 'x': Error: ${workspaceFailure(code)}`);
      };
      Object.assign(host.electronAPI!.workspaceTests as object, { lessonCheck: refuse, run: refuse });
      const words = dom.tFor(locale)(`u2Tests.unavailable.${code}`);
      await guide.press();
      await dom.waitFor(() => expect(status()).toBe(words));
      expect(words).not.toMatch(/[/\\]|Error|workspace/i);

      await useProjectTests.getState().run();
      dom.render(<TestsView />, { locale });
      expect(dom.screen.getByText(words, { selector: '[data-tests-view] *' })).toBeTruthy();
      const notice = useNotifications.getState().items.find((item) => item.kind === 'tests')!;
      if (code === 'cancelled') expect(notice.status).toBe('cancelled');
      else expect(notice).toMatchObject({ status: 'error', detail: words });
      const kept = useIDEStore.getState().consoleEntries.filter((entry) => entry.message.includes(`(${code})`));
      expect(kept.length).toBeGreaterThanOrEqual(2);
      // it is shown at the detailed level of Output only
      expect(entriesForLevel(kept, 'normal')).toEqual([]);
    });
});
