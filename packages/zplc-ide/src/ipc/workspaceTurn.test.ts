// The main process does one operation at a time: these are the turns that the window takes, without a view.
import { afterEach, describe, expect, it, jest, mock } from 'bun:test';
import { projectLoaderStub } from '../test/projectLoaderStub';

await mock.module('../utils/projectLoader', () => projectLoaderStub());
const { cancelTurn, takeTurn, TURN_WAIT_LIMIT_MS, useWaitingOperations } = await import('./workspaceTurn');

const waiting = () => useWaitingOperations.getState().waiting;
afterEach(() => jest.useRealTimers());

/** A bridge whose operations end when they are told to. */
function host() {
  const bridge = {};
  const started: string[] = [];
  const ends = new Map<string, ReturnType<typeof Promise.withResolvers<string>>>();
  const ask = (operation: 'run' | 'compile' | 'lessonCheck' | 'assistant') =>
    takeTurn(bridge, operation, () => {
      started.push(operation);
      const end = Promise.withResolvers<string>();
      ends.set(operation, end);
      return end.promise;
    });
  return { bridge, started, ends, ask };
}

describe('the turns of a window at its project', () => {
  it('starts at once when nothing runs, and the others in the order they were asked for, also after a failure', async () => {
    const { started, ends, ask } = host();
    const first = ask('run');
    const second = ask('lessonCheck');
    const third = ask('compile');
    expect([started, waiting()]).toEqual([['run'], ['lessonCheck', 'compile']]);
    ends.get('run')!.reject(new Error('gone'));
    expect(await first.catch((error: Error) => error.message)).toBe('gone');
    expect([started, waiting()]).toEqual([['run', 'lessonCheck'], ['compile']]);
    ends.get('lessonCheck')!.resolve('graded');
    expect(await second).toBe('graded');
    ends.get('compile')!.resolve('built');
    expect(await third).toBe('built');
    expect(waiting()).toEqual([]);
  });

  it('cancels what it is asked to cancel, waiting or running, and nothing else', async () => {
    const { bridge, started, ends, ask } = host();
    let aborted = 0;
    const abort = async () => {
      aborted += 1;
      return { requested: true };
    };
    const running = ask('assistant');
    const check = ask('lessonCheck').catch((error: Error) => error.message);
    expect(await cancelTurn(bridge, 'compile', abort)).toEqual({ requested: false });
    expect(await cancelTurn(bridge, 'lessonCheck', abort)).toEqual({ requested: true });
    expect([await check, aborted, waiting()]).toEqual(['Workspace operation failed (cancelled)', 0, []]);
    expect(await cancelTurn(bridge, 'assistant', abort)).toEqual({ requested: true });
    expect(aborted).toBe(1);
    ends.get('assistant')!.resolve('answered');
    await running;
    expect(started).toEqual(['assistant']);
  });

  it('does not wait for ever', async () => {
    jest.useFakeTimers();
    const { started, ends, ask } = host();
    const running = ask('run');
    const check = ask('lessonCheck').catch((error: Error) => error.message);
    jest.advanceTimersByTime(TURN_WAIT_LIMIT_MS - 1);
    expect(waiting()).toEqual(['lessonCheck']);
    jest.advanceTimersByTime(1);
    expect(await check).toBe('Workspace operation failed (busy)');
    ends.get('run')!.resolve('done');
    await running;
    expect([started, waiting()]).toEqual([['run'], []]);
  });
});
