// The notice of a Stop that the board does not answer yet (UX-026). The adapter is scripted: no board.
import { afterEach, beforeEach, describe, expect, it, jest } from 'bun:test';

import { t } from '../i18n';
import { useNotifications } from '../store/notifications';
import { STOP_NOTICE_MS, stopWithNotice } from './stopWithNotice';

const settle = async () => {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
};
const titles = () => useNotifications.getState().items.map((entry) => entry.title);

/** A stop that the test answers or refuses. */
function pendingStop(type: 'serial' | 'native') {
  let answer: () => void = () => undefined;
  let refuse: (error: Error) => void = () => undefined;
  const stopped = new Promise<void>((resolve, reject) => {
    answer = resolve;
    refuse = reject;
  });
  return { adapter: { type, stop: () => stopped }, answer: () => answer(), refuse: (error: Error) => refuse(error) };
}

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
  useNotifications.setState(useNotifications.getInitialState(), true);
});

describe('UX-026 a Stop that the board does not answer yet', () => {
  it('says so after a few seconds, and takes the notice away when the answer comes', async () => {
    const { adapter, answer } = pendingStop('serial');
    const stop = stopWithNotice(adapter);
    jest.advanceTimersByTime(STOP_NOTICE_MS - 1);
    expect(titles()).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(titles()).toEqual([t('notices.stop.waiting')]);
    answer();
    await stop;
    expect(titles()).toEqual([]);
  });

  it('takes the notice away when the stop fails, and passes the failure on', async () => {
    const { adapter, refuse } = pendingStop('serial');
    const failure = stopWithNotice(adapter).then(
      () => null,
      (error: Error) => error,
    );
    jest.advanceTimersByTime(STOP_NOTICE_MS);
    expect(titles()).toHaveLength(1);
    refuse(new Error('the port is gone'));
    expect((await failure)?.message).toBe('the port is gone');
    expect(titles()).toEqual([]);
  });

  it('shows nothing for a stop that is answered in time, nor for the simulation', async () => {
    const quick = pendingStop('serial');
    const stop = stopWithNotice(quick.adapter);
    quick.answer();
    await stop;
    const simulation = pendingStop('native');
    void stopWithNotice(simulation.adapter);
    await settle();
    jest.advanceTimersByTime(STOP_NOTICE_MS * 2);
    expect(titles()).toEqual([]);
  });
});
