import { describe, expect, test } from 'bun:test';
import {
  allJourneys,
  capJourney,
  failureLine,
  layoutLine,
  journeyCapSeconds,
  judge,
  parseShard,
  PLATFORM_NOT_POSSIBLE,
  selectJourneys,
  shardJourneys,
  runProblems,
} from './run-journeys';
import { pageEventLines, viteReloads } from './journeyApp';
import { bypassingWaits } from './journeysWaitScan';
import { CAP_MARGIN_MS, JOURNEY_TIME_FACTOR, journeyFactor, scaleWait, waitBound, waitFor, waiting } from './journeyTiming';
import type { Journey } from './journeys';

const pass = { status: 'pass' } as const;
const fail = { status: 'fail' } as const;
const gaps = { 'known gap': 'IDE-001' };

describe('journey verdict', () => {
  test('passes when every journey passes and every listed gap still fails', () => {
    expect(
      judge(
        [
          { name: 'a', outcome: pass },
          { name: 'known gap', outcome: fail },
        ],
        gaps,
      ),
    ).toEqual([]);
  });

  test('a listed gap that is not possible counts as the gap, not as a new failure', () => {
    expect(judge([{ name: 'known gap', outcome: { status: 'not-possible' } }], gaps)).toEqual([]);
  });

  // owner L868: a journey that cannot run on a platform is a visible skip there, never a silent one, and a failure still fails
  test('a journey registered as not possible on this platform is a skip there, and its failure still fails the run', () => {
    const limits = { 'only on linux': 'reads /proc' };
    expect(judge([{ name: 'only on linux', outcome: { status: 'not-possible' } }], {}, limits)).toEqual([]);
    expect(judge([{ name: 'only on linux', outcome: fail }], {}, limits)).toEqual(['"only on linux" failed and is not a known gap']);
    expect(judge([{ name: 'only on linux', outcome: pass }], {}, limits)).toEqual([]);
  });

  test('what is not possible on Windows and on macOS is listed with its reason, and nothing on Linux', () => {
    const names = new Set(allJourneys().map((journey) => journey.name));
    const short = (platform: NodeJS.Platform) => Object.keys(PLATFORM_NOT_POSSIBLE[platform] ?? {}).map((name) => name.split(' ')[0]);
    expect(short('win32')).toEqual(['58', '64a', '64b', '64c', '64d', '64e', '35', '53']);
    expect(short('darwin')).toEqual(['CRS-025', 'Golden', '35', '53', 'VIS-002', 'VIS-016', '73']);
    expect(PLATFORM_NOT_POSSIBLE.linux).toBeUndefined();
    for (const limits of Object.values(PLATFORM_NOT_POSSIBLE))
      for (const [name, reason] of Object.entries(limits ?? {})) {
        expect(names.has(name)).toBe(true);
        expect(reason.length).toBeGreaterThan(20);
      }
  });

  test('names a failure that is not listed', () => {
    expect(
      judge(
        [
          { name: 'a', outcome: fail },
          { name: 'b', outcome: { status: 'not-possible' } },
        ],
        gaps,
      ),
    ).toEqual(['"a" failed and is not a known gap', '"b" is not possible and is not a known gap']);
  });

  test('a listed gap that passes now must leave the list, so the list can only shrink', () => {
    expect(judge([{ name: 'known gap', outcome: pass }], gaps)).toEqual([
      '"known gap" passes now: remove its entry (IDE-001) from KNOWN_GAPS',
    ]);
  });
});

const stubJourney = (name: string): Journey => ({
  name,
  example: 'none',
  proves: [],
  partly: [],
  run: async () => {},
});

describe('WebGL journey registration', () => {
  const base = [stubJourney('12 Restore the session')];
  const webgl = [stubJourney('VIS-002 framing'), stubJourney('VIS-016 look')];
  const names = (journeys: Array<{ name: string }>) => journeys.map((j) => j.name);

  test('registers WebGL journeys when the runtime probe finds WebGL 2', () => {
    const result = selectJourneys(base, webgl, { probe: { status: 'available' } });
    expect(names(result.selected)).toEqual(['12 Restore the session', 'VIS-002 framing', 'VIS-016 look']);
    expect(result.notPossible).toEqual([]);
  });

  test('a page that loaded without a WebGL 2 context is a not-possible result that fails the run', () => {
    const reason = 'WebGL 2 is not available on this runner';
    const result = selectJourneys(base, webgl, { probe: { status: 'absent', reason } });
    expect(names(result.selected)).toEqual(['12 Restore the session']);
    expect(names(result.notPossible)).toEqual(['VIS-002 framing', 'VIS-016 look']);
    for (const skipped of result.notPossible) expect(skipped.outcome).toEqual({ status: 'not-possible', detail: reason, notes: [] });
    expect(judge(result.notPossible, {})).toHaveLength(2);
  });

  test('a probe launch error, timeout or crash does not skip: the journeys run and pass or fail on their own', () => {
    const result = selectJourneys(base, webgl, { probe: { status: 'error' } });
    expect(names(result.selected)).toEqual(['12 Restore the session', 'VIS-002 framing', 'VIS-016 look']);
    expect(result.notPossible).toEqual([]);
  });
});

describe('journey shards', () => {
  const names = (journeys: Array<{ name: string }>) => journeys.map((j) => j.name);

  test('the shards of any count cover every journey exactly once', () => {
    const all = names(allJourneys());
    expect(new Set(all).size).toBe(all.length);
    for (const count of [1, 2, 3, 4, 6, 8]) {
      const covered = Array.from({ length: count }, (_, index) => names(shardJourneys(allJourneys(), `${index + 1}/${count}`))).flat();
      expect(covered.slice().sort()).toEqual(all.slice().sort());
    }
  });

  test('a shard is stable for a given list, and keeps the order of the list', () => {
    const list = ['a', 'b', 'c', 'd', 'e'].map(stubJourney);
    expect(names(shardJourneys(list, '1/2'))).toEqual(['a', 'c', 'e']);
    expect(names(shardJourneys(list, '2/2'))).toEqual(['b', 'd']);
    expect(names(shardJourneys(list, '2/2'))).toEqual(names(shardJourneys(list, '2/2')));
    expect(names(shardJourneys(list, undefined))).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  test('a malformed shard, or one with no journey, is an error and never a silent skip', () => {
    for (const bad of ['', '0/4', '5/4', '1/0', 'x/4', '1/2/3', '1.5/4', '-1/4'])
      expect(() => parseShard(bad)).toThrow(/ZPLC_JOURNEY_SHARD/);
    expect(() => shardJourneys([stubJourney('a')], '2/3')).toThrow(/no journey/);
  });
});

describe('journey time factor', () => {
  test('Linux waits as written; the other systems wait the declared factor longer', () => {
    expect(JOURNEY_TIME_FACTOR.linux).toBe(1);
    expect(scaleWait(45_000, 'linux')).toBe(45_000);
    expect(scaleWait(1_000, 'darwin')).toBe(1_000 * JOURNEY_TIME_FACTOR.darwin);
    expect(scaleWait(1_000, 'win32')).toBe(1_000 * JOURNEY_TIME_FACTOR.win32);
    expect(journeyFactor('freebsd')).toBe(1);
  });

  // see journeysWaitScan.ts
  test('no wait of a journey bypasses the factor', () => {
    expect(bypassingWaits()).toEqual([]);
  });
});

describe('the cap of one journey', () => {
  test('is the factor times 75 s rounded up to 50 s on macOS and Windows, and none on Linux', () => {
    expect(journeyCapSeconds('linux')).toBeUndefined();
    expect(journeyCapSeconds('darwin')).toBe(200);
    expect(journeyCapSeconds('win32')).toBe(300);
  });

  test('a journey that hangs is cut at the cap and reported as a TIME failure naming the step it waited on', async () => {
    waiting.what = 'the Welcome screen';
    const outcome = await capJourney('11 A journey', new Promise<never>(() => {}), 20);
    expect(outcome.status).toBe('fail');
    expect(outcome.detail).toBe('TIME: "11 A journey" ran past its cap of 0.02 s while waiting for the Welcome screen');
  });

  test('a journey that ends before the cap keeps its own result', async () => {
    expect(await capJourney('a', Promise.resolve({ status: 'pass', detail: '', notes: [] }), 1_000)).toEqual({
      status: 'pass',
      detail: '',
      notes: [],
    });
    expect(await capJourney('a', Promise.resolve({ status: 'pass', detail: '', notes: [] }), undefined)).toMatchObject({ status: 'pass' });
  });

  test('a wait ends a margin before the cap of its journey: a 90 s bound is 360 s on Windows, past the 300 s cap', () => {
    const now = 1_000_000;
    const deadline = now + 300_000;
    expect(waitBound(90_000, now, deadline, 'win32')).toEqual({ ms: 300_000 - CAP_MARGIN_MS, cut: true });
    // a wait that fits keeps its scaled bound, and one that starts late gets what is left before the margin
    expect(waitBound(20_000, now, deadline, 'win32')).toEqual({ ms: 80_000, cut: false });
    expect(waitBound(60_000, now + 250_000, deadline, 'win32')).toEqual({ ms: 50_000 - CAP_MARGIN_MS, cut: true });
    expect(waitBound(60_000, deadline, deadline, 'win32')).toEqual({ ms: 0, cut: true });
  });

  test('on Linux, which has no cap, every wait keeps the bound it was written with', () => {
    expect(waitBound(900_000, 0, undefined, 'linux')).toEqual({ ms: 900_000, cut: false });
  });

  test('a wait cut by the cap fails with its own message, naming what it waited for, before the cap', async () => {
    const run = async () => {
      await waitFor('the status rail to say Running', () => undefined, 90_000);
      return { status: 'pass' as const, detail: '', notes: [] };
    };
    waiting.deadline = Date.now() + CAP_MARGIN_MS + 300;
    try {
      const outcome = await capJourney(
        '52 a lesson plant',
        run().catch((error: Error) => ({ status: 'fail' as const, detail: error.message, notes: [] })),
        CAP_MARGIN_MS + 300,
      );
      expect(outcome.status).toBe('fail');
      // the wait reads the clock again after the deadline was set, so the cut can come out 1 ms short
      expect(outcome.detail).toMatch(/^Timed out waiting for the status rail to say Running \(cut at 0\.(29\d|3) s/);
    } finally {
      waiting.deadline = undefined;
    }
  });

  test('a check that never answers does not hold its wait past the cap', async () => {
    waiting.deadline = Date.now() + CAP_MARGIN_MS + 300;
    try {
      const started = Date.now();
      await expect(waitFor('the CDP answer', () => new Promise<undefined>(() => {}), 90_000)).rejects.toThrow(
        'Timed out waiting for the CDP answer',
      );
      expect(Date.now() - started).toBeLessThan(2_000);
    } finally {
      waiting.deadline = undefined;
    }
  });

  test('a failure is written as it happens, with the first line of its error only', () => {
    expect(failureLine('7 Name', { status: 'fail', detail: 'Timed out waiting for X\n    at a.ts:1\n--- app output ---', notes: [] })).toBe(
      '  FAILED 7 Name: Timed out waiting for X',
    );
    expect(failureLine('7 Name', { status: 'not-possible', detail: 'no way', notes: [] })).toBe('  NOT POSSIBLE 7 Name: no way');
    expect(failureLine('7 Name', { status: 'pass', detail: '', notes: [] })).toBeUndefined();
  });

  test('the layout of a failed journey is one line with the size, the sidebars and the measured widths', () => {
    expect(
      layoutLine({ inner: [1440, 900], dpr: 1, primaryVisible: true, secondaryVisible: false, primary: 280, secondary: 0, group: 1100 }),
    ).toBe('  layout 1440x900@1 primary(visible)=280 secondary(hidden)=0 group=1100');
  });
});

describe('what a failed journey says of its page', () => {
  test('the lines of Vite that name a reload or its cause are kept, and nothing else of its output', () => {
    const output = [
      '  VITE v7.3.8  ready in 174 ms',
      '  \u001b[32m➜\u001b[39m  Local:   http://127.0.0.1:3200/',
      '5:08:43 AM [vite] (client) \u001b[32m✨ new dependencies optimized: monaco-editor/esm/nls.messages.es.js\u001b[39m',
      '5:08:43 AM [vite] (client) ✨ optimized dependencies changed. reloading',
      '5:09:00 AM [vite] (client) hmr update /src/index.css',
      '5:09:01 AM [vite] (client) page reload src/main.tsx',
      '',
    ].join('\n');
    expect(viteReloads(output)).toEqual([
      '✨ new dependencies optimized: monaco-editor/esm/nls.messages.es.js',
      '✨ optimized dependencies changed. reloading',
      'page reload src/main.tsx',
    ]);
  });

  test('each event has its moment from the start of the journey, and a journey with none says so', () => {
    const events = [
      { at: 13_250, what: 'vite: page reload src/main.tsx' },
      { at: 13_400, what: 'page: http://127.0.0.1:3200/' },
    ];
    expect(pageEventLines(events, 1_000)).toEqual([
      '  at 12.3 s vite: page reload src/main.tsx', // 12.25 rounded
      '  at 12.4 s page: http://127.0.0.1:3200/',
    ]);
    expect(pageEventLines([], 1_000)).toEqual(['  no page navigation and no reload by Vite']);
  });
});

describe('the verdict of a run with ZPLC_JOURNEY_ONLY (cut steps 3 and 11 rely on its exit)', () => {
  const notPossible = { status: 'not-possible' } as const;
  test('a selected journey that fails or is not possible fails the run', () => {
    expect(runProblems([{ name: 'a', outcome: fail }], 'a', {}, {})).toEqual(['"a" failed and is not a known gap']);
    expect(runProblems([{ name: 'a', outcome: notPossible }], 'a', {}, {})).toEqual(['"a" is not possible and is not a known gap']);
  });

  test('a selected known gap or platform limit keeps its exemption', () => {
    expect(runProblems([{ name: 'known gap', outcome: fail }], 'known', gaps, {})).toEqual([]);
    expect(runProblems([{ name: 'b', outcome: notPossible }], 'b', {}, { b: 'no WebGL 2' })).toEqual([]);
  });

  test('a selection whose journeys all pass exits clean', () => {
    expect(
      runProblems(
        [
          { name: 'a', outcome: pass },
          { name: 'ab', outcome: pass },
        ],
        'a',
        {},
        {},
      ),
    ).toEqual([]);
  });

  test('a pattern that selects nothing fails with the pattern named', () => {
    expect(runProblems([], 'nothing', {}, {})).toEqual(['No journey matches ZPLC_JOURNEY_ONLY=nothing']);
  });

  test('a full run is judged as before', () => {
    const results = [
      { name: 'a', outcome: pass },
      { name: 'known gap', outcome: pass },
      { name: 'c', outcome: fail },
    ];
    expect(runProblems(results, undefined, gaps, {})).toEqual(judge(results, gaps, {}));
  });
});
