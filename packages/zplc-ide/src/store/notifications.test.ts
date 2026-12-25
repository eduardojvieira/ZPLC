import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

import { announcementsSnapshot, resetAnnouncements } from '../utils/announce';
import {
  NOTIFICATION_LIMIT,
  SUCCESS_VISIBLE_MS,
  advanceNotification,
  beginNotification,
  dismissNotification,
  expireNotifications,
  finishNotification,
  useNotifications,
  type AppNotification,
} from './notifications';

const base = { kind: 'build' as const, title: 'Building project', details: 'output' as const };
const t0 = 1_000;

describe('the notification model (IDE-021)', () => {
  it('shows a long operation as running, with progress and a cancel action, until it ends', () => {
    let cancelled = 0;
    const list = beginNotification(
      [],
      {
        ...base,
        cancel: () => {
          cancelled += 1;
        },
      },
      'a',
      t0,
    );
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'a', kind: 'build', status: 'running', details: 'output', startedAt: t0 });
    list[0]!.cancel?.();
    expect(cancelled).toBe(1);
    const done = finishNotification(
      list,
      'a',
      { kind: 'build', status: 'success', title: 'Build succeeded', detail: 'Motor.zplc, 420 bytes', details: 'output' },
      t0 + 50,
    );
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({
      id: 'a',
      status: 'success',
      title: 'Build succeeded',
      detail: 'Motor.zplc, 420 bytes',
      finishedAt: t0 + 50,
    });
    expect(done[0]!.cancel).toBeUndefined();
  });

  it('links every result to the panel that holds its details', () => {
    const failed = finishNotification(
      beginNotification([], base, 'a', t0),
      'a',
      { kind: 'build', status: 'error', title: 'Build failed', details: 'problems' },
      t0 + 5,
    );
    expect(failed[0]).toMatchObject({ status: 'error', details: 'problems' });
    const saved = finishNotification([], 'b', { kind: 'save', status: 'success', title: 'Saved Motor.st', details: 'output' }, t0);
    expect(saved[0]).toMatchObject({ id: 'b', kind: 'save', status: 'success', details: 'output' });
  });

  it('shows the result of an operation that the user had already dismissed', () => {
    const running = beginNotification([], base, 'a', t0);
    const dismissed = dismissNotification(running, 'a');
    expect(dismissed).toEqual([]);
    const result = finishNotification(
      dismissed,
      'a',
      { kind: 'build', status: 'error', title: 'Build failed', details: 'problems' },
      t0 + 10,
    );
    expect(result.map((entry) => entry.status)).toEqual(['error']);
  });

  it('keeps only the latest finished result of a kind, and never drops one that is still running', () => {
    let list: AppNotification[] = [];
    list = finishNotification(list, 'save-1', { kind: 'save', status: 'success', title: 'Saved A', details: 'output' }, t0);
    list = finishNotification(list, 'save-2', { kind: 'save', status: 'success', title: 'Saved B', details: 'output' }, t0 + 1);
    expect(list.map((entry) => entry.title)).toEqual(['Saved B']);
    list = beginNotification(list, { ...base }, 'build-1', t0 + 2);
    list = beginNotification(list, { ...base, title: 'Building again' }, 'build-2', t0 + 3);
    expect(list.filter((entry) => entry.kind === 'build').map((entry) => entry.id)).toEqual(['build-1', 'build-2']);
  });

  it('is bounded: the oldest finished results go first', () => {
    let list: AppNotification[] = [];
    for (let index = 0; index < NOTIFICATION_LIMIT + 4; index += 1) {
      list = finishNotification(
        list,
        `n${index}`,
        { kind: index % 2 === 0 ? 'tests' : 'deploy', status: 'error', title: `Result ${index}`, details: 'output' },
        t0 + index,
      );
    }
    expect(list.length).toBeLessThanOrEqual(NOTIFICATION_LIMIT);
    expect(list.at(-1)!.title).toBe(`Result ${NOTIFICATION_LIMIT + 3}`);
  });

  it('lets a success go after a few seconds, and keeps a failure, a warning and a cancellation until they are dismissed', () => {
    let list: AppNotification[] = [];
    list = finishNotification(list, 's', { kind: 'save', status: 'success', title: 'Saved', details: 'output' }, t0);
    list = finishNotification(list, 'e', { kind: 'build', status: 'error', title: 'Build failed', details: 'problems' }, t0);
    list = finishNotification(list, 'w', { kind: 'deploy', status: 'warning', title: 'Earlier build received', details: 'output' }, t0);
    list = finishNotification(list, 'c', { kind: 'tests', status: 'cancelled', title: 'Tests cancelled', details: 'tests' }, t0);
    list = beginNotification(list, { kind: 'connection', title: 'Connecting', details: 'output' }, 'r', t0);
    expect(expireNotifications(list, t0 + SUCCESS_VISIBLE_MS - 1)).toHaveLength(5);
    expect(expireNotifications(list, t0 + SUCCESS_VISIBLE_MS + 1).map((entry) => entry.id)).toEqual(['e', 'w', 'c', 'r']);
  });

  it('dismissing a notification that is not on the list changes nothing', () => {
    const list = beginNotification([], base, 'a', t0);
    expect(dismissNotification(list, 'missing')).toBe(list);
  });
});

describe('the notification store (IDE-021)', () => {
  // The precondition is set here, not inherited: another test file can leave a notice in the shared store.
  beforeEach(() => useNotifications.getState().clear());
  afterEach(() => useNotifications.getState().clear());

  it('begins an operation, finishes it in place, and dismisses it', () => {
    const store = useNotifications.getState();
    const id = store.begin({ kind: 'deploy', title: 'Deploying program', details: 'output' });
    expect(useNotifications.getState().items.map((entry) => entry.status)).toEqual(['running']);
    store.finish(id, { kind: 'deploy', status: 'success', title: 'Program deployed and stopped', details: 'output' });
    expect(useNotifications.getState().items.map((entry) => [entry.id, entry.status])).toEqual([[id, 'success']]);
    store.dismiss(id);
    expect(useNotifications.getState().items).toEqual([]);
  });

  it('reports a result that had no running phase', () => {
    useNotifications.getState().report({ kind: 'save', status: 'error', title: 'Could not save Motor.st', details: 'output' });
    expect(useNotifications.getState().items[0]).toMatchObject({ kind: 'save', status: 'error', title: 'Could not save Motor.st' });
  });
});

describe('what the notification store says to the shared announcer (UX-026)', () => {
  beforeEach(resetAnnouncements);
  afterEach(() => useNotifications.getState().clear());

  it(
    'announces the start of a long operation, and its result with the detail, for a build, a save, a deploy, a connection and a test ' +
      'run',
    () => {
      const store = useNotifications.getState();
      const id = store.begin({ kind: 'build', title: 'Building project', details: 'output' });
      expect(announcementsSnapshot().polite.message).toBe('Building project');
      store.finish(id, { kind: 'build', status: 'success', title: 'Build succeeded', detail: 'main.st compiled', details: 'output' });
      expect(announcementsSnapshot().polite.message).toBe('Build succeeded. main.st compiled');
      for (const kind of ['save', 'deploy', 'connection', 'tests'] as const) {
        store.report({ kind, status: 'success', title: `Result of ${kind}`, details: 'output' });
        expect(announcementsSnapshot().polite.message).toBe(`Result of ${kind}`);
      }
    },
  );

  it('raises an error as a fault, in the assertive region, and a warning or a cancellation politely', () => {
    const store = useNotifications.getState();
    store.report({ kind: 'build', status: 'error', title: 'Canonical workspace build failed', details: 'problems' });
    expect(announcementsSnapshot().assertive.message).toBe('Canonical workspace build failed');
    expect(announcementsSnapshot().polite.message).toBe('');
    store.report({ kind: 'deploy', status: 'cancelled', title: 'Deploy cancelled', details: 'output' });
    expect(announcementsSnapshot().polite.message).toBe('Deploy cancelled');
  });
});

describe('a failure offers its way back (IDE-021, UX-021)', () => {
  it('keeps the recovery action of a failure, and drops it from a success', () => {
    let tried = 0;
    const recover = {
      label: 'Try again',
      run: () => {
        tried += 1;
      },
    };
    const failed = finishNotification([], 'a', { kind: 'save', status: 'error', title: 'Could not save', details: 'output', recover }, t0);
    failed[0]!.recover?.run();
    expect(failed[0]!.recover?.label).toBe('Try again');
    expect(tried).toBe(1);
    const ok = finishNotification([], 'b', { kind: 'save', status: 'success', title: 'Saved', details: 'output', recover }, t0);
    expect(ok[0]!.recover).toBeUndefined();
  });
});

describe('a normal event with something to offer (ST-08)', () => {
  it('keeps its action, is not replaced by the success of the same action, and leaves by itself', () => {
    const recover = { label: 'Preferences', run: () => undefined };
    const said = finishNotification([], 'a', { kind: 'save', status: 'info', title: 'Saved first', details: 'output', recover }, t0);
    expect(said[0]!.recover?.label).toBe('Preferences');
    const list = finishNotification(said, 'b', { kind: 'run', status: 'success', title: 'Running', details: 'output' }, t0);
    expect(list.map((entry) => entry.id)).toEqual(['a', 'b']);
    expect(expireNotifications(list, t0 + SUCCESS_VISIBLE_MS + 1)).toEqual([]);
  });
});

describe('one notice per composite action (FLW-013, FLW-001)', () => {
  afterEach(() => useNotifications.getState().clear());
  const ok = (kind: 'build' | 'run' | 'save', title: string) => ({ kind, status: 'success' as const, title, details: 'output' as const });

  it('FLW-013 a second success replaces the first', () => {
    let list = finishNotification([], 'a', ok('build', 'Build succeeded'), t0);
    list = finishNotification(list, 'b', ok('run', 'Running'), t0 + 1);
    expect(list.map((entry) => entry.id)).toEqual(['b']);
  });

  it('a build that succeeds takes the failed build away, and a run that succeeds both; a failed run of a program that builds stays', () => {
    const failed = (kind: 'build' | 'run', details: 'problems' | 'output') => ({
      kind,
      status: 'error' as const,
      title: 'Failed',
      details,
    });
    const after = (failure: ReturnType<typeof failed>, kind: 'build' | 'run') =>
      finishNotification(finishNotification([], 'a', failure, t0), 'b', ok(kind, 'Good'), t0 + 1).map((entry) => entry.id);
    expect(after(failed('build', 'problems'), 'build')).toEqual(['b']);
    expect(after(failed('run', 'problems'), 'build')).toEqual(['b']);
    expect(after(failed('run', 'output'), 'build')).toEqual(['a', 'b']);
    expect(after(failed('run', 'output'), 'run')).toEqual(['b']);
  });

  it('FLW-013 a failure stays until dismissed and is not replaced by a success', () => {
    let list = finishNotification([], 'a', { kind: 'save', status: 'error', title: 'Save failed', details: 'output' }, t0);
    list = finishNotification(list, 'b', ok('build', 'Build succeeded'), t0 + 1);
    list = finishNotification(list, 'c', ok('run', 'Running'), t0 + 2);
    expect(list.map((entry) => entry.id)).toEqual(['a', 'c']);
    expect(expireNotifications(list, t0 + SUCCESS_VISIBLE_MS * 2).map((entry) => entry.id)).toEqual(['a']);
  });

  it('a deploy that works takes away what the earlier deploys said of the program on the board, and no other failure', () => {
    const failed = (id: string, kind: 'deploy' | 'connection') => ({
      id,
      kind,
      status: 'error' as const,
      title: id,
      details: 'output' as const,
    });
    let list = finishNotification([], 'a', failed('deploy failed', 'deploy'), t0);
    list = finishNotification(list, 'b', failed('connection failed', 'connection'), t0);
    list = finishNotification(list, 'c', { kind: 'deploy', status: 'success', title: 'Deployed', details: 'output' }, t0 + 1);
    expect(list.map((entry) => entry.id)).toEqual(['b', 'c']);
  });

  it('FLW-001 advance changes the step of a running notice and keeps its id and its cancel action', () => {
    const cancel = () => undefined;
    const list = beginNotification([], { kind: 'run', title: 'Saving', details: 'output', cancel }, 'a', t0);
    const next = advanceNotification(list, 'a', 'Building');
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({ id: 'a', kind: 'run', status: 'running', title: 'Building', startedAt: t0 });
    expect(next[0]!.cancel).toBe(cancel);
  });

  it('advance on a finished notice changes nothing', () => {
    const done = finishNotification([], 'a', ok('save', 'Saved'), t0);
    expect(advanceNotification(done, 'a', 'Building')).toBe(done);
    expect(advanceNotification(done, 'missing', 'Building')).toBe(done);
  });

  it('FLW-001 the store announces a step once per change', () => {
    resetAnnouncements();
    const store = useNotifications.getState();
    const id = store.begin({ kind: 'run', title: 'Saving', details: 'output' });
    store.advance(id, 'Building');
    expect(announcementsSnapshot().polite.message).toBe('Building');
    const { seq } = announcementsSnapshot().polite;
    store.advance(id, 'Building');
    expect(announcementsSnapshot().polite.seq).toBe(seq);
  });
});
