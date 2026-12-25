/** LNK-007, LNK-011: the wait between two frames when its worker fails. A failure is an answer, and the next wait has a new worker. */
import { afterEach, describe, expect, it } from 'bun:test';
import { createSteadyPace } from './steadyPace';

class FakeWorker {
  static made: FakeWorker[] = [];
  static works = true;
  onmessage: ((event: { data: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  over = false;
  constructor() {
    if (!FakeWorker.works) throw new Error('refused');
    FakeWorker.made.push(this);
  }
  postMessage([id, ms]: [number, number]) {
    if (!this.over && ms < 1000) setTimeout(() => this.onmessage?.({ data: id }), ms);
  }
  terminate() {
    this.over = true;
  }
}
const pacer = (grace = 40) => createSteadyPace(() => new FakeWorker() as unknown as Worker, grace);

afterEach(() => {
  FakeWorker.made = [];
  FakeWorker.works = true;
});

describe('the steady wait between two frames', () => {
  it('waits in one worker, which it keeps', async () => {
    const pace = pacer();
    await pace(1);
    await Promise.all([pace(1), pace(2)]);
    expect(FakeWorker.made).toHaveLength(1);
  });

  it('LNK-011 a worker that fails ends every wait with an error, and the next wait has a new one', async () => {
    const pace = pacer(10_000);
    const waits = [pace(5000), pace(6000)].map((wait) => wait.then(() => 'waited').catch(() => 'failed'));
    FakeWorker.made[0]!.onerror!();
    expect(await Promise.all(waits)).toEqual(['failed', 'failed']);
    await pace(1);
    expect(FakeWorker.made).toHaveLength(2);
  });

  it('LNK-011 a worker that dies in silence is noticed, and is replaced', async () => {
    const pace = pacer();
    await pace(1);
    FakeWorker.made[0]!.over = true;
    await expect(pace(1)).rejects.toThrow();
    await pace(1);
    expect(FakeWorker.made).toHaveLength(2);
  });

  it('LNK-011 a worker that cannot be made is a failed wait, never an error that nobody hears', async () => {
    const pace = pacer();
    FakeWorker.works = false;
    await expect(pace(1)).rejects.toThrow('refused');
    FakeWorker.works = true;
    await pace(1);
    expect(FakeWorker.made).toHaveLength(1);
  });
});
