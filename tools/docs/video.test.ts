// The video of the run of the first screen of the site (SR-17): what is asked of ffmpeg and what of its answer refuses a video. No
// ffmpeg runs here: only the computer that takes the captures needs it.
import { describe, expect, it } from 'bun:test';

import type { RunJson } from './landing-run';
import { VIDEO_LIMIT, type VideoFacts, videoArguments, videoProblems } from './video';

const run: RunJson = {
  frames: 191,
  fps: 50,
  program: [0, 400, 3060],
  signals: { Start: [[0, 400]], EyeFar: [[3050, 3800]], Run: [[0, 3050]] },
  size: { plant: [1560, 860], program: [924, 1020] },
  end: 3800,
};
const facts: VideoFacts = { codec: 'vp9', size: [1560, 860], rate: '50/1', level: -99, frames: 191, bytes: 400_000 };

describe('the video of the run', () => {
  it('passes when its time is that of run.json', () => {
    expect(videoProblems('webm', 'light', facts, run)).toEqual([]);
    expect(videoProblems('mp4', 'dark', { ...facts, codec: 'h264', level: 42 }, run)).toEqual([]);
  });

  it('is refused for another codec, size, rate, count of frames, end or weight', () => {
    const wrong: [Partial<VideoFacts>, string][] = [
      [{ codec: 'av1' }, 'is av1, not vp9'],
      [{ size: [1560, 858] }, '1560x858'],
      [{ rate: '25/1' }, '25/1'],
      [{ frames: 190 }, '190 frames'],
      [{ bytes: VIDEO_LIMIT.dark + 1 }, 'weighs'],
    ];
    for (const [fact, problem] of wrong)
      expect(videoProblems('webm', 'dark', { ...facts, ...fact }, run)).toEqual([expect.stringContaining(problem)]);
    expect(videoProblems('webm', 'dark', facts, { ...run, end: 3680 })).toEqual(['ends at 3800 ms and the run at 3680 ms']);
  });

  it('is refused in H.264 above level 4.2, which older phones do not play and the page does not announce', () => {
    const h264 = { ...facts, codec: 'h264' };
    expect(videoProblems('mp4', 'light', { ...h264, level: 50 }, run)).toEqual(['is H.264 level 50, above 42']);
  });

  it('is made at the rate of the run, without sound, with a key frame near every moment', () => {
    for (const video of ['webm', 'mp4'] as const) {
      const asked = videoArguments(video, '/frames/%03d.png', '/out').join(' ');
      expect(asked).toContain('-framerate 50 -i /frames/%03d.png');
      expect(asked).toContain(' -g 25 ');
      expect(asked).toContain(' -an ');
    }
  });
});
