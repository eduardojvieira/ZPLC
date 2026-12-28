import { describe, expect, test } from 'bun:test';

import { clockDuring, costLine, paceOf, PHASES, sampleCost, slowest5, type CostPort } from './frameCost';

/**
 * A machine with one clock: `cpu` ms to hand a frame over, then `gpu` ms to draw it, while the processor goes on with the next. With
 * `sleepy`, a card that was idle for more than 5 ms has lowered its frequency and takes that many times longer for its next frame.
 */
function machine(cpu: number, gpu: number, sleepy = 1) {
  let clock = 0;
  let cardDone = 0;
  const port: CostPort = {
    now: () => clock,
    submit() {
      const idle = clock - cardDone;
      clock += cpu;
      cardDone = Math.max(cardDone, clock) + (idle > 5 ? gpu * sleepy : gpu);
    },
    wait: () => void (clock = Math.max(clock, cardDone)),
    async until(ms) {
      clock = Math.max(clock, ms);
    },
    async nextFrame() {},
  };
  return port;
}
const phase = (name: string) => PHASES.find((p) => p.name === name)!;

describe('PL-01 the diagnostic of the first measure', () => {
  test('the calls and the wait of a frame are told apart, and add up to what the first measure charges', async () => {
    const cost = await sampleCost(machine(4, 7), phase('one at a time'));
    expect(cost.frames).toBe(60);
    expect([cost.calls.median, cost.wait.median, cost.frame.median]).toEqual([4, 7, 11]);
  });

  // The batches started 16.7 ms apart, so a scene whose batch took longer than that had no pause at all, and another one had 18 ms.
  test('the pause after a batch is the same whatever the batch took, and back to back there is none', async () => {
    for (const [cpu, gpu] of [
      [1, 2],
      [3, 4],
      [4, 9],
    ] as const)
      for (const name of ['one at a time', 'three in a row'])
        expect((await sampleCost(machine(cpu, gpu), phase(name))).pause.median).toBeCloseTo(1000 / 60, 5);
    expect((await sampleCost(machine(2, 2), phase('one at a time, back to back'))).pause.median).toBe(0);
  });

  test('a card that lowers its frequency in the pause shows it: the paced frames wait longer than the ones back to back', async () => {
    const waits = async (name: string) => (await sampleCost(machine(1, 7, 1.5), phase(name))).wait.median;
    expect([await waits('one at a time'), await waits('one at a time, back to back')]).toEqual([10.5, 7]);
  });

  test('frames handed over in a row come near what the slower of the two takes, and a frame alone costs the sum', async () => {
    const cost = async (name: string) => {
      const { frames, frame } = await sampleCost(machine(6, 6), phase(name));
      expect(frames).toBe(60);
      return frame.median;
    };
    expect(await cost('one at a time, back to back')).toBeCloseTo(12, 5);
    expect(await cost('three in a row, back to back')).toBeCloseTo(8, 5);
    expect(await cost('ten in a row, back to back')).toBeCloseTo(6.6, 5);
  });

  test('the slowest 5 % is the third of sixty, as the product judges it, and a run of the card is read from the samples inside it', () => {
    expect(slowest5(Array.from({ length: 60 }, (_, i) => i + 1))).toBe(58);
    const clock = [
      { at: 0, mhz: 800, busy: 0 },
      { at: 10, mhz: 1400, busy: 50 },
      { at: 20, mhz: 2600, busy: 90 },
      { at: 30, mhz: 800, busy: 0 },
    ];
    expect(clockDuring(clock, 5, 25)).toEqual({ min: 1400, median: 2600, max: 2600, busy: 90 });
    expect(clockDuring(clock, 100, 200)).toBeUndefined();
  });

  test('a line of the report names the calls, the wait, the pause and the frequency', async () => {
    const cost = await sampleCost(machine(4, 7), phase('one at a time'));
    const line = costLine('one at a time', cost, { min: 800, median: 1100, max: 2799, busy: 40 });
    for (const part of ['calls 4.0', 'wait 7.0', 'pause', '1100 MHz']) expect(line).toContain(part);
    expect(costLine('one at a time', cost, undefined)).toContain('frequency not readable');
  });

  test('counts the frames of the display that no picture came for', () => {
    const every = (ms: number, n: number) => Array.from({ length: n }, (_, i) => i * ms);
    const display = every(1000 / 60, 60);
    expect(paceOf(display, display)).toMatchObject({ lost: 0, lostPercent: 0, lostAt60Percent: 0 });
    // every fourth picture comes one frame late: three pictures for four frames of the display
    const late = every(1000 / 60, 81).filter((_, i) => i % 4 !== 3);
    expect(paceOf(late, display)).toMatchObject({ lost: 20, lostPercent: 25 });
    // a display of 144 Hz that gets a picture every second frame loses half of its own, and nothing that one of 60 Hz would show
    const fast = paceOf(every(1000 / 72, 80), every(1000 / 144, 60));
    expect([Math.round(fast.lostPercent), fast.lostAt60Percent]).toEqual([50, 0]);
  });
});
