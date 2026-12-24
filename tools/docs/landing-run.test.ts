// The run of the first screen of the site (SR-17 of specs/014-zplc-2-1-release-quality/site-redesign.md): what the command decides
// without the application. The pictures themselves are taken by `bun run docs:screenshots -- --landing`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';

import { transpileLDToST } from '../../packages/zplc-ide/src/transpiler/ldToST';
import comments from './landing-run.comments.json';
import {
  type LadderProgram,
  LANDING_FRAMES,
  LANDING_RUN_FILES,
  landingProgram,
  type RunRecord,
  runJson,
  rungCrop,
  sameRun,
  SOURCE,
  stateOf,
} from './landing-run';

const shipped = JSON.parse(readFileSync(join(new URL('../../', import.meta.url).pathname, SOURCE.program), 'utf8')) as LadderProgram;
const LOCALES = ['en', 'es'] as const;

describe('the copies of the lesson that the pictures show', () => {
  /** The Structured Text the compiler gets, without its comments. */
  const logic = (program: LadderProgram) => {
    const out = transpileLDToST(program);
    expect(out.errors).toEqual([]);
    return out.source
      .replace(/\(\*[\s\S]*?\*\)|\/\/.*$/gm, '')
      .replace(/\s+/g, ' ')
      .trim();
  };

  it('have the logic of the shipped project, in both languages', () => {
    expect(logic(shipped)).toContain('Running');
    for (const locale of LOCALES) {
      const copy = landingProgram(shipped, locale);
      expect(logic(copy)).toBe(logic(shipped));
      expect(copy.variables).toEqual(shipped.variables);
      // the same elements in the same order and the same row: only empty columns leave
      const elements = (program: LadderProgram) =>
        program.rungs.map((rung) => rung.grid.map((row) => row.flatMap(({ element }) => (element ? [{ ...element, col: 0 }] : []))));
      expect(elements(copy)).toEqual(elements(shipped));
    }
  });

  it('leave the shipped program as it is', () => {
    const before = JSON.stringify(shipped);
    landingProgram(shipped, 'es');
    expect(JSON.stringify(shipped)).toBe(before);
  });

  it('give every rung its comment in both languages, short enough for the card', () => {
    expect(Object.keys(comments)).toEqual(shipped.rungs.map(({ id }) => id));
    for (const locale of LOCALES)
      for (const rung of landingProgram(shipped, locale).rungs) {
        expect(rung.comment).toBe(comments[rung.id as keyof typeof comments][locale]);
        expect(rung.comment.length).toBeGreaterThan(0);
        expect(rung.comment.length).toBeLessThanOrEqual(50);
      }
    for (const { en, es } of Object.values(comments)) expect(es).not.toBe(en);
  });

  it('refuse a program whose rungs the file of comments does not know', () => {
    const other = { ...shipped, rungs: [...shipped.rungs, { ...shipped.rungs[0]!, id: 'rung_9' }] };
    expect(() => landingProgram(other, 'es')).toThrow('rung_9');
  });
});

/** A run of two scans a frame: Start for the first 40 scans, EyeFar and the stop at scan 305, between two frames. */
const record = (): RunRecord => {
  const scans = Array.from({ length: (LANDING_FRAMES - 1) * 2 + 1 }, (_, n) => ({
    atMs: 500 + n * 10,
    values: { Start: n < 40, EyeFar: n >= 305, Running: n < 305, Run: n < 305, Emit: n < 40 },
  }));
  return {
    scans,
    frames: Array.from({ length: LANDING_FRAMES }, (_, n) => 500 + n * 20),
    size: { plant: [1560, 860], program: [924, 1008] },
  };
};

describe('run.json', () => {
  it('has the times, the states and the edges of the run, in ms from the first frame', () => {
    expect(runJson(record())).toEqual({
      frames: 190,
      fps: 50,
      program: [0, 400, 3060],
      signals: { Start: [[0, 400]], EyeFar: [[3050, 3780]], Run: [[0, 3050]] },
      size: { plant: [1560, 860], program: [924, 1008] },
      end: 3780,
    });
  });

  it('begins at the first frame, not at the press that comes before it', () => {
    const run = record();
    const early = [480, 490].map((atMs) => ({ atMs, values: { Start: true, EyeFar: false, Running: true, Run: true, Emit: true } }));
    expect(runJson({ ...run, scans: [...early, ...run.scans] })).toEqual(runJson(run));
  });

  it('refuses a run that does not show the three states in order, or whose video would not be at real speed', () => {
    const never = record();
    for (const scan of never.scans) Object.assign(scan.values, { EyeFar: false, Run: true });
    expect(() => runJson(never)).toThrow('EyeFar');
    const uneven = record();
    uneven.frames[5]! += 10;
    expect(() => runJson(uneven)).toThrow('real speed');
    // even, and still not real: a frame every 3 scans, shown 50 times a second
    const fast = record();
    fast.frames = fast.frames.map((_, n) => 500 + n * 30);
    expect(() => runJson(fast)).toThrow('real speed');
    const short = record();
    short.frames.pop();
    expect(() => runJson(short)).toThrow(`${LANDING_FRAMES} frames`);
  });

  it('names the state of the program from its own values', () => {
    expect(stateOf({ Start: true, EyeFar: false, Run: true })).toBe(0);
    expect(stateOf({ Start: false, EyeFar: false, Run: true })).toBe(1);
    expect(stateOf({ Start: false, EyeFar: true, Run: false })).toBe(2);
    expect(stateOf({ Start: false, EyeFar: false, Run: false })).toBeUndefined();
  });

  it('is one file only when every theme and language gave the same run', () => {
    expect(() => sameRun({ 'light-en': record(), 'dark-es': record() })).not.toThrow();
    const late = record();
    late.scans[305]!.values.EyeFar = false;
    expect(() => sameRun({ 'light-en': record(), 'dark-es': late })).toThrow('dark-es');
  });
});

describe('the picture of the program', () => {
  const cards = (ys: number[]) => ys.map((y) => ({ x: 260, y, width: 462, height: 110 }));

  it('is cut so that four equal parts hold one rung each, with half the gap above and below', () => {
    expect(rungCrop(cards([100, 226, 352, 478]))).toEqual({ x: 260, y: 92, width: 462, height: 504 });
  });

  it('is refused when the pitch is not equal, a card has another size or a rung is missing', () => {
    expect(() => rungCrop(cards([100, 226, 353, 478]))).toThrow('pitch');
    expect(() => rungCrop([...cards([100, 226, 352]), { x: 260, y: 478, width: 462, height: 124 }])).toThrow('size');
    expect(() => rungCrop(cards([100, 226, 352]))).toThrow('4 rungs');
  });
});

it('lists the videos and the still of each theme, the pictures of the program and run.json', () => {
  expect(LANDING_RUN_FILES).toHaveLength(19);
  for (const file of ['plant-light.webp', 'plant-light.webm', 'plant-dark.mp4', 'program-dark-es-2.webp', 'run.json'])
    expect(LANDING_RUN_FILES).toContain(`landing/run/${file}`);
});
