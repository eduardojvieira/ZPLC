// What a learner meets after Check: the verdict at the top of the Guide, said once, in the words of the lesson.
import { afterEach, describe, expect, it } from 'bun:test';
import { setupDom, stubMonaco, stubProjectLoader } from '../../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { LESSON_INDEX } = await import('../../generated/lessonIndex');
const { useAppSettings } = await import('../../store/useAppSettings');
const { useIDEStore } = await import('../../store/useIDEStore');
const { useLearnUi } = await import('../../learn/learnUi');
const { useLearnProgress } = await import('../../learn/progressState');
const { announcementsSnapshot, resetAnnouncements } = await import('../../utils/announce');
const { bindCommands } = await import('../../commands/bus');
const { Guide } = await import('./Guide');

const lesson = LESSON_INDEX.lessons.find((entry) => entry.id === 'first-blink-simulation')!;
const HASH = 'a'.repeat(64);
const URI = `zplc://runtime/snapshot/${lesson.scenario.id}/110/${HASH}`;
const TOP = 160;

const record = (failed: boolean) => ({
  schemaVersion: 1,
  lessonId: lesson.id,
  lessonVersion: 1,
  track: 'simulation',
  scenarioId: lesson.scenario.id,
  scenarioSha256: HASH,
  programSha256: HASH,
  runtimeVersion: '2.1.0',
  time: '2026-11-20T12:00:00.000Z',
  result: failed ? 'failed' : 'passed',
  assertions: { total: 10, passed: failed ? 9 : 10 },
  failedAssertions: failed
    ? [
        {
          index: 9,
          kind: 'FALLING',
          atMs: 1100,
          expected: { 'FirstBlink.Lamp': false },
          observed: { 'FirstBlink.Lamp': false },
          trace: { scenarioId: lesson.scenario.id, traceSha256: HASH, cursor: 110, atMs: 1100, uri: URI },
        },
      ]
    : [],
});

const host = window as unknown as { electronAPI?: Record<string, unknown> };
const before = host.electronAPI;
afterEach(() => {
  host.electronAPI = before;
  resetAnnouncements();
});

const grade = () => document.querySelector<HTMLElement>('[data-learn-grade]')!;
/** How far the verdict is below the top of the Guide, laid out as a browser does: 1100 px down the scrolled content. */
const offset = () => grade().getBoundingClientRect().top - TOP;

/** The Guide of the first lesson over a host that answers `answer` to Check, with the lesson passed before or not. */
function openGuide(answer: unknown, passedBefore = false) {
  // polite and assertive messages share one counter: a message of another file must not count here
  resetAnnouncements();
  host.electronAPI = { ...before, workspaceTests: { cancel: async () => undefined, lessonCheck: async () => answer } };
  dom.patchStore(useAppSettings, {
    settings: { ...useAppSettings.getState().settings, unlockAllLessons: true, hideSolutions: false, saveBeforeRun: 'always' },
  } as never);
  const passed = { state: 'passed', grade: null, passedAt: null, startedAt: null, hintsShown: [], solutionShown: false, hardware: null };
  dom.patchStore(useLearnProgress, {
    document: passedBefore ? { schemaVersion: 2, last: null, lessons: { [lesson.id]: passed } } : null,
    loaded: true,
    failed: false,
    recordGrade: async () => true,
  } as never);
  const session = useIDEStore.getState().projectSession;
  dom.patchStore(useLearnUi, { selected: lesson.id, starting: false, workspace: { lessonId: lesson.id, session } } as never);
  dom.patchStore(useIDEStore, { isProjectOpen: true, workspaceScenarioLink: { workspaceId: 'w', projectSession: session } } as never);
  const view = dom.render(<Guide />);
  const scroller = grade().parentElement!;
  scroller.getBoundingClientRect = () => new DOMRect(1000, TOP, 280, 480);
  grade().getBoundingClientRect = () => new DOMRect(1000, TOP + 1100 - scroller.scrollTop, 280, 600);
  const check = document.querySelector<HTMLButtonElement>('[data-learn-check]')!;
  return { ...view, check, press: () => view.user.click(check) };
}
const graded = (kind: string) => dom.waitFor(() => expect(grade().getAttribute('data-learn-grade')).toBe(kind));

describe('the result of Check in the Guide', () => {
  for (const failed of [true, false])
    it(`a ${failed ? 'fail' : 'pass'} is brought to the top of the Guide and announced once, with the focus where it was`, async () => {
      const guide = openGuide({ ok: true, record: record(failed) }, true);
      expect(offset()).toBe(1100);
      const start = announcementsSnapshot().polite.seq;
      const kind = failed ? 'failed' : 'passed';
      await guide.press();
      await graded(kind);
      expect(offset()).toBe(0);
      expect(document.activeElement).toBe(guide.check);
      expect(announcementsSnapshot().polite.seq).toBe(start + 1);
      expect(announcementsSnapshot().polite.message).toBe(`${failed ? 0 : 1} of 1 tests passed. ${dom.t(`learn.grade.${kind}.title`)}`);
      // the announcer is the one live region that says it
      expect(grade().closest('[role="status"], [aria-live]')).toBeNull();
      expect(grade().querySelector('[role="status"], [aria-live]')).toBeNull();

      // the person scrolls away: only the next check brings it back
      grade().parentElement!.scrollTop = 0;
      guide.rerender(<Guide />);
      expect(offset()).toBe(1100);
      await guide.press();
      await dom.waitFor(() => expect(announcementsSnapshot().polite.seq).toBe(start + 2));
      expect(offset()).toBe(0);
    });

  it('ST-07 a lesson that has just passed reads as completed, not as completed some time ago', async () => {
    const guide = openGuide({ ok: true, record: record(false) }, true);
    await guide.press();
    await graded('passed');
    const progress = document.querySelector(`[aria-label="${dom.t('learn.lessonProgress')}"]`)!;
    expect(progress.textContent).toStartWith('Completed ·');
  });

  it('a check of a program that does not build says so, and the build shows its errors (SU-13)', async () => {
    const ran: string[] = [];
    const unbind = bindCommands({ 'build.compile': () => void ran.push('build') });
    const guide = openGuide({ ok: false, reason: 'not-graded', codes: ['UNEXPECTED_TOKEN'] });
    await guide.press();
    await graded('not-built');
    expect(grade().textContent).toContain(dom.t('learn.grade.notBuilt.title'));
    expect(offset()).toBe(0);
    expect(announcementsSnapshot().polite.message).toBe(dom.t('learn.grade.notBuilt.title'));
    expect(ran).toEqual(['build']);
    unbind();
  });

  it('the next lesson, when it appears, takes a row above the button that was pressed (SU-32)', async () => {
    const guide = openGuide({ ok: true, record: record(false) }, true);
    await guide.press();
    await graded('passed');
    const next = document.querySelector('[data-guide-next-lesson]')!;
    expect(next.nextElementSibling).toBe(guide.check);
    expect(next.classList.contains('w-full')).toBe(true);
  });

  it('a check that gave no grade says why next to the result', async () => {
    const guide = openGuide({ ok: false, reason: 'build-failed', codes: ['ST2001'] });
    await guide.press();
    const status = document.querySelector('[data-learn-check-status]')!;
    await dom.waitFor(() => expect(status.textContent).not.toBe(''));
    expect(grade().nextElementSibling).toBe(status);
  });

  it('a check that the learner cancelled leaves the Guide where it was', async () => {
    const guide = openGuide(null);
    Object.assign(host.electronAPI!.workspaceTests as object, {
      lessonCheck: async () => {
        throw new Error('Workspace operation failed (cancelled)');
      },
    });
    const at = offset();
    await guide.press();
    const status = document.querySelector('[data-learn-check-status]')!;
    await dom.waitFor(() => expect(status.textContent).toBe(dom.t('u2Tests.unavailable.cancelled')));
    expect(offset()).toBe(at);
  });

  it('after a fail of a lesson passed before, the next lesson does not stand out; after a pass it does', async () => {
    for (const failed of [true, false]) {
      const guide = openGuide({ ok: true, record: record(failed) }, true);
      await guide.press();
      await graded(failed ? 'failed' : 'passed');
      const next = document.querySelector('[data-guide-next-lesson]')!;
      expect(next.getAttribute('data-variant')).toBe(failed ? 'secondary' : 'primary');
      guide.unmount();
    }
  });
});

describe('the words of the verdict in the Guide', () => {
  it('it says what failed with no address, hash or scenario kind; they are in the closed record of the lesson', async () => {
    const guide = openGuide({ ok: true, record: record(true) });
    await guide.press();
    await graded('failed');
    const text = grade().textContent!;
    expect(text).not.toMatch(/zplc:|[0-9a-f]{16}|FALLING|assertion/);
    expect(text).toContain('What the lesson asks and your program did not do, in 1 of 10 checks:');
    expect(document.querySelector('[data-learn-failures]')!.textContent).toBe(
      'Between 900 and 1100 ms: FirstBlink.Lamp never changed from ON to OFF; at 1100 ms it was OFF.',
    );
    const files = document.querySelector<HTMLDetailsElement>('[data-guide-files]')!;
    expect(files.open).toBe(false);
    expect(files.textContent).toContain(`10 FALLING · 1100 ms · ${URI}`);
    // the progress keeps passes only: the record does not say that nothing was checked above what the check found
    expect(files.textContent).not.toContain(dom.t('u3Guide.files.noRecord'));
  });
});
