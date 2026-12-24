import { readFileSync } from 'node:fs';
import { withEnglishMessages } from '../i18n/inlineMessages';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import { labSampleIndex, labSamplePlace, labSceneFrame, nextLabPlayback, recordedLabScenes, type LabScene } from './labPlayback';

describe('Lab playback', () => {
  test('clamps a selected sample', () => {
    expect(labSampleIndex(-2, 3)).toBe(0);
    expect(labSampleIndex(8, 3)).toBe(2);
    expect(labSampleIndex(1.8, 3)).toBe(1);
  });

  test('fails closed when there is no validated preview', () => {
    expect(recordedLabScenes({ kind: 'passed', message: 'ok', diagnostics: [], artifacts: [], hasEvidence: true })).toEqual([]);
  });

  test('projects exact recorded motor samples rather than index-derived animation', () => {
    const scene: LabScene = {
      id: 'motor',
      label: 'Motor',
      kind: 'motor',
      passed: true,
      assertions: [],
      totalSamples: 2,
      samples: [
        { atMs: 100, command: false, running: false, atSpeed: false, speedPermilleAfterTick: 0 },
        { atMs: 900, command: true, running: true, atSpeed: true, speedPermilleAfterTick: 1000 },
      ],
    };
    expect(labSceneFrame(scene, 0)).toEqual({ kind: 'motor', atMs: 100, command: false, running: false, atSpeed: false, speedPermille: 0 });
    expect(labSceneFrame(scene, 1)).toEqual({ kind: 'motor', atMs: 900, command: true, running: true, atSpeed: true, speedPermille: 1000 });
    expect(labSceneFrame(scene, 101)).toEqual(labSceneFrame(scene, 1));
  });

  test('projects exact recorded tank values for distinct samples', () => {
    const scene: LabScene = {
      id: 'tank',
      label: 'Tank',
      kind: 'tank',
      passed: false,
      assertions: [],
      totalSamples: 2,
      samples: [
        { atMs: 0, pump: 'STOPPED', alarm: 'NORMAL', levelLowInput: true, levelHighInput: false, levelPermilleAfterTick: 120 },
        { atMs: 500, pump: 'RUNNING', alarm: 'ALARM', levelLowInput: false, levelHighInput: true, levelPermilleAfterTick: 870 },
      ],
    };
    expect(labSceneFrame(scene, 0)).toMatchObject({
      atMs: 0,
      pump: 'STOPPED',
      alarm: 'NORMAL',
      low: true,
      high: false,
      levelPermille: 120,
    });
    expect(labSceneFrame(scene, 1)).toMatchObject({
      atMs: 500,
      pump: 'RUNNING',
      alarm: 'ALARM',
      low: false,
      high: true,
      levelPermille: 870,
    });
  });

  test('the place of a sample counts the samples of the run that are not shown', () => {
    const scene = (totalSamples: number, times: number[]): LabScene => ({
      id: 'motor',
      label: 'Motor',
      kind: 'motor',
      passed: true,
      assertions: [],
      totalSamples,
      samples: times.map((atMs) => ({ atMs, command: true, running: true, atSpeed: true, speedPermilleAfterTick: 1000 })),
    });
    const cut = scene(31, [0, 10, 100, 300]);
    expect([0, 1, 2, 3].map((index) => labSamplePlace(cut, index))).toEqual([1, 2, 11, 31]);
    const whole = scene(3, [0, 10, 20]);
    expect([0, 1, 2].map((index) => labSamplePlace(whole, index))).toEqual([1, 2, 3]);
  });

  test('stops playback on the final recorded sample', () => {
    expect(nextLabPlayback(0, 2)).toEqual({ index: 1, playing: true });
    expect(nextLabPlayback(1, 2)).toEqual({ index: 1, playing: false });
  });

  test('keeps the Lab view recorded, manually controllable, and explicitly non-HIL', () => {
    const source = withEnglishMessages(readFileSync(join(import.meta.dir, 'LabPanel.tsx'), 'utf8'));
    // LRN-020: the recorded run is labelled as a replay, and says it is not live runtime, hardware or HIL evidence.
    expect(source).toContain('Replay of a recorded run');
    expect(source).toContain('a replay is not runtime, hardware or HIL evidence.');
    // the empty state and its next action belong to the plant document now (PLS-001), not to the replay
    expect(source).not.toContain('Run host scenarios');
    expect(source).toContain('Play');
    expect(source).toContain('Pause');
    expect(source).toContain('Step');
    expect(source).toContain('Reset');
    expect(source).toContain('prefers-reduced-motion: reduce');
    expect(source).toContain('Playback is disabled while reduced motion is enabled.');
    expect(source).not.toContain('index %');
    expect(source).toContain("d={frame.diverter ? 'M350 100l28 22' : 'M350 100l0 30'}");
    expect(source).not.toContain('d="M350 100l${');
  });
});
