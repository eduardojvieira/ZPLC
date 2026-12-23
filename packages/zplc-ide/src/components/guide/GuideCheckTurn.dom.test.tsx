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
const root = realpathSync(mkdtempSync(join(tmpdir(), 'busy-')));
afterEach(() => {
  host.electronAPI = before;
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
  dom.patchStore(useLearnUi, { selected: lesson.id, starting: false, workspace: { lessonId: lesson.id, session } } as never);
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

describe('Check with the Guide closed before it ends', () => {
  const said = () => useNotifications.getState().items.filter((item) => item.kind === 'tests');
  it('a notice says the verdict', async () => {
    const guide = await open();
    await guide.press();
    guide.view.unmount();
    const before = said().length;
    guide.check.resolve();
    await dom.waitFor(() => expect(said().length).toBe(before + 1));
    expect(said()).toContainEqual(expect.objectContaining({ status: 'success', title: dom.t('learn.grade.passed.title') }));
  });

  it('with the Guide open the Guide says it, and there is no notice', async () => {
    const guide = await open();
    const before = said().length;
    guide.check.resolve();
    await guide.press();
    await dom.waitFor(() => expect(kind()).toBe('passed'));
    expect(said().length).toBe(before);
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
