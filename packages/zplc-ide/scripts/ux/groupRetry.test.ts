import { describe, expect, it } from 'bun:test';

import { captureGroup, type ConditionRun } from './capture';

// F-063: one launch that met net::ERR_NETWORK_CHANGED three times lost all 22 lessons of its group
const planned = ['editor.ld', 'lesson.motor-plant-feedback', 'lesson.blink'];
const done: ConditionRun = { captures: [], failed: [], notes: ['clicked Retry once'], parts: { a: 2 } };

describe('F-063 a launch group that fails is relaunched once, with a fresh profile', () => {
  it('captures every surface and lesson after one failed launch, and notes the relaunch and why', async () => {
    let launches = 0;
    const run = await captureGroup('the launch with software GL', planned, async () => {
      launches++;
      if (launches === 1) throw new Error('real preload bridge and Welcome screen: timed out\nmore lines');
      return done;
    });
    expect(launches).toBe(2);
    expect(run.failed).toEqual([]);
    expect(run.parts).toEqual({ a: 2 });
    expect(run.notes).toEqual([
      'the launch with software GL was relaunched once with a fresh profile: real preload bridge and Welcome screen: timed out',
      'clicked Retry once',
    ]);
  });

  it('marks every surface and lesson of the group failed, with the reason, when the relaunch fails too', async () => {
    let launches = 0;
    const run = await captureGroup('the lesson launch', planned, async () => {
      launches++;
      throw new Error(`load ${launches} failed`);
    });
    expect(launches).toBe(2);
    expect(run.captures).toEqual([]);
    expect(run.failed).toEqual(planned.map((surface) => ({ surface, reason: 'the lesson launch failed: load 2 failed' })));
    expect(run.notes).toEqual(['the lesson launch was relaunched once with a fresh profile: load 1 failed']);
  });
});
