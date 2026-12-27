// The notice of a Stop or a Reset that the board does not answer yet (UX-026). The adapter is scripted: no board.
import { afterEach, beforeEach, describe, expect, it, jest } from 'bun:test';

import { t } from '../i18n';
import { useNotifications } from '../store/notifications';
import { SLOW_ANSWER_MS, SLOW_STOP_ANSWER_MS, askWithNotice } from './askWithNotice';

const settle = async () => {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
};
const titles = () => useNotifications.getState().items.map((entry) => entry.title);

/** A command that the test answers or refuses; the other one must not be called. */
function pending(type: 'serial' | 'native', command: 'stop' | 'reset') {
  let answer: () => void = () => undefined;
  let refuse: (error: Error) => void = () => undefined;
  const ended = new Promise<void>((resolve, reject) => {
    answer = resolve;
    refuse = reject;
  });
  const called = (name: 'stop' | 'reset') => () => (name === command ? ended : Promise.reject(new Error(`${name} was called`)));
  return {
    adapter: { type, stop: called('stop'), reset: called('reset') },
    answer: () => answer(),
    refuse: (error: Error) => refuse(error),
  };
}

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
  useNotifications.setState(useNotifications.getInitialState(), true);
});

describe('UX-026 a stop or a reset that the board does not answer yet', () => {
  describe.each(['stop', 'reset'] as const)('%s', (command) => {
    const slow = command === 'stop' ? SLOW_STOP_ANSWER_MS : SLOW_ANSWER_MS;
    it('says so after a few seconds, and takes the notice away when the answer comes', async () => {
      const { adapter, answer } = pending('serial', command);
      const asked = askWithNotice(adapter, command);
      jest.advanceTimersByTime(slow - 1);
      expect(titles()).toEqual([]);
      jest.advanceTimersByTime(1);
      expect(titles()).toEqual([t(`notices.${command}.waiting`)]);
      answer();
      await asked;
      expect(titles()).toEqual([]);
    });

    it('takes the notice away when it fails, and passes the failure on', async () => {
      const { adapter, refuse } = pending('serial', command);
      const failure = askWithNotice(adapter, command).then(
        () => null,
        (error: Error) => error,
      );
      jest.advanceTimersByTime(slow);
      expect(titles()).toHaveLength(1);
      refuse(new Error('the port is gone'));
      expect((await failure)?.message).toBe('the port is gone');
      expect(titles()).toEqual([]);
    });

    it('shows nothing when it is answered in time, nor for the simulation', async () => {
      const quick = pending('serial', command);
      const asked = askWithNotice(quick.adapter, command);
      quick.answer();
      await asked;
      const simulation = pending('native', command);
      void askWithNotice(simulation.adapter, command);
      await settle();
      jest.advanceTimersByTime(slow * 2);
      expect(titles()).toEqual([]);
    });
  });

  it('for stop says after 2 s that the program may still be running, and waits up to 30 s', async () => {
    const { adapter, answer } = pending('serial', 'stop');
    const asked = askWithNotice(adapter, 'stop');
    jest.advanceTimersByTime(1999);
    expect(titles()).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(titles()).toEqual([t('notices.stop.waiting')]);
    expect(useNotifications.getState().items[0]?.detail).toContain('may still be running');
    expect(useNotifications.getState().items[0]?.detail).toContain('30 s');
    answer();
    await asked;
    expect(titles()).toEqual([]);
  });
});
