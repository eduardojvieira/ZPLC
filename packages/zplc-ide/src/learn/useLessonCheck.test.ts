import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { createElement, useEffect } from 'react';
import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { useIDEStore } = await import('../store/useIDEStore');
const { useAppSettings } = await import('../store/useAppSettings');
const { answerConfirmation, currentConfirmation, mountConfirmHost } = await import('../store/actionConfirm');
const { useLessonCheck } = await import('./useLessonCheck');
const { useNotifications } = await import('../store/notifications');

type Hook = ReturnType<typeof useLessonCheck>;
const modified = { id: 'f1', path: 'src/main.st', name: 'main.st', language: 'ST', content: 'x', isModified: true, diskContent: 'y' };
const host = window as unknown as { electronAPI?: Record<string, unknown> };
const before = host.electronAPI;
let calls: string[];
let latest: Hook;

function Probe({ per }: { per: boolean }) {
  const hook = useLessonCheck(() => undefined, per ? { save: 'per-preference' } : undefined);
  useEffect(() => {
    latest = hook;
  });
  return null;
}

beforeEach(() => {
  calls = [];
  host.electronAPI = {
    ...before,
    workspaceTests: { cancel: async () => undefined, lessonCheck: async () => (calls.push('check'), { status: 'unavailable' }) },
  };
  dom.patchStore(useAppSettings, { settings: { ...useAppSettings.getState().settings, saveBeforeRun: 'always' } } as never);
  dom.patchStore(useIDEStore, {
    isProjectOpen: true,
    workspaceScenarioLink: { workspaceId: 'w', projectSession: useIDEStore.getState().projectSession },
    loadedFiles: new Map([['f1', { ...modified } as never]]),
    saveAllFiles: async () => {
      calls.push('save');
      useIDEStore.setState({ loadedFiles: new Map([['f1', { ...modified, isModified: false } as never]]) });
    },
  } as never);
});
afterEach(() => {
  host.electronAPI = before;
});

const HASH = 'a'.repeat(64);
const record = {
  schemaVersion: 1,
  lessonId: 'first-blink',
  lessonVersion: 1,
  track: 'simulation',
  scenarioId: 'FirstBlink',
  scenarioSha256: HASH,
  programSha256: HASH,
  runtimeVersion: '1.0.0',
  time: '2026-10-10T12:00:00.000Z',
  result: 'passed',
  assertions: { total: 3, passed: 3 },
  failedAssertions: [],
};

describe('the lesson check hook', () => {
  it('LRN-022 without the option the old gate stays: an unsaved document is refused and nothing is saved or run', async () => {
    dom.render(createElement(Probe, { per: false }));
    expect(latest.canRun).toBe(false);
    await dom.act(() => latest.run('any-lesson'));
    expect(calls).toEqual([]);
  });

  it('FLW-006 with the Guide option an unsaved document is saved per the preference and then checked', async () => {
    dom.render(createElement(Probe, { per: true }));
    expect(latest.canRun).toBe(true);
    await dom.act(() => latest.run('any-lesson'));
    expect(calls).toEqual(['save', 'check']);
  });

  it('FLW-006 with Ask and Cancel nothing is saved or run, and the refusal is named', async () => {
    dom.patchStore(useAppSettings, { settings: { ...useAppSettings.getState().settings, saveBeforeRun: 'ask' } } as never);
    const unmount = mountConfirmHost();
    dom.render(createElement(Probe, { per: true }));
    const run = latest.run('any-lesson');
    await dom.waitFor(() => expect(currentConfirmation()).not.toBeNull());
    await dom.act(async () => {
      answerConfirmation(false);
      await run;
    });
    unmount();
    expect(calls).toEqual([]);
    expect(latest.declined('any-lesson')).toBe('cancelled');
  });

  it('FLW-006 a project switch during the Ask question runs nothing', async () => {
    dom.patchStore(useAppSettings, { settings: { ...useAppSettings.getState().settings, saveBeforeRun: 'ask' } } as never);
    const unmount = mountConfirmHost();
    dom.render(createElement(Probe, { per: true }));
    const run = latest.run('any-lesson');
    await dom.waitFor(() => expect(currentConfirmation()).not.toBeNull());
    await dom.act(async () => {
      // another project is opened while the question is on screen, then the learner says Save
      const next = useIDEStore.getState().projectSession + 1;
      useIDEStore.setState({ projectSession: next, workspaceScenarioLink: { workspaceId: 'other', projectSession: next } });
      answerConfirmation(true);
      await run;
    });
    unmount();
    expect(calls).not.toContain('check');
  });

  // R4-21: the notice of the failed build stayed, with Go to problem, after a check that built the corrected program
  it('a check that builds the program ends the notice of the failed build; one that does not build keeps it', async () => {
    const failed = () => useNotifications.getState().items.filter((entry) => entry.kind === 'build' && entry.status === 'error').length;
    const answers = (answer: unknown) => {
      (host.electronAPI!.workspaceTests as Record<string, unknown>).lessonCheck = async () => answer;
    };
    useNotifications.getState().clear();
    useNotifications.getState().report({ kind: 'build', status: 'error', title: 'Build failed', details: 'problems' });
    dom.render(createElement(Probe, { per: true }));
    answers({ ok: false, reason: 'not-graded', codes: ['TEST_CANCELLED'] });
    await dom.act(() => latest.run('first-blink'));
    expect(failed()).toBe(1);
    answers({ ok: true, record });
    await dom.act(() => latest.run('first-blink'));
    expect(failed()).toBe(0);
    useNotifications.getState().clear();
  });
});
