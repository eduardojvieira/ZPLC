import { describe, expect, it } from 'bun:test';

import { createBackgroundTimer } from './backgroundTimer';

class FakeWorker {
  posted: Array<[number, number]> = [];
  terminated = false;
  onmessage: ((event: { data: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(data: [number, number]) {
    this.posted.push(data);
  }
  fire(id: number) {
    this.onmessage?.({ data: id });
  }
  terminate() {
    this.terminated = true;
  }
}

describe('the background timer of a session', () => {
  it('schedules in a worker, not in the timers of the hidden page', () => {
    const made: FakeWorker[] = [];
    const timer = createBackgroundTimer(() => {
      const worker = new FakeWorker();
      made.push(worker);
      return worker as unknown as Worker;
    });
    let fired = 0;
    timer.schedule(10_000, () => (fired += 1));
    expect(made).toHaveLength(1);
    expect(made[0]!.posted).toEqual([[1, 10_000]]);
    made[0]!.fire(1);
    expect(fired).toBe(1);
    timer.schedule(10_000, () => (fired += 1));
    expect(made).toHaveLength(1);
    timer.cancel();
    made[0]!.fire(2);
    expect(fired).toBe(1);
    timer.dispose();
    expect(made[0]!.terminated).toBe(true);
  });

  it('falls back for good after the first failure of the worker, and never makes a second one', async () => {
    const made: FakeWorker[] = [];
    const timer = createBackgroundTimer(() => {
      const worker = new FakeWorker();
      made.push(worker);
      return worker as unknown as Worker;
    });
    let ran = 0;
    timer.schedule(5, () => (ran += 1));
    made[0]!.onerror?.();
    expect(made).toHaveLength(1);
    expect(made[0]!.terminated).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(made).toHaveLength(1);
    expect(ran).toBe(1);
    timer.dispose();
  });

  it('falls back to a normal timer when there is no worker', async () => {
    const timer = createBackgroundTimer(() => null);
    const done = new Promise<void>((resolve) => timer.schedule(1, resolve));
    await done;
  });
});
