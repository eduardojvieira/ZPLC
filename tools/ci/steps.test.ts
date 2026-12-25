// SR-01: the pass runs its steps in order and stops at the first that fails.
import { afterAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { runSteps, type Step } from './steps';

const base = join(process.env.TMPDIR ?? join(homedir(), '.cache', 'zplc-tmp'), 'steps-test-');
mkdirSync(dirname(base), { recursive: true });
const root = mkdtempSync(base);
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** A step that appends its name to `trail` and then runs `code`. */
const step = (trail: string, name: string, code = '', extra: Partial<Step> = {}): Step => ({
  name,
  cwd: root,
  command: [process.execPath, '-e', `require('node:fs').appendFileSync(${JSON.stringify(trail)}, '${name};'); ${code}`],
  ...extra,
});
const trailFile = (name: string) => join(root, `${name}.trail`);
/** What the journey runner prints right after the results. */
const table = '\nJourney             Example           Result        Known gap / notes';

describe('runSteps', () => {
  it('runs in order and stops at the first failed step, with its message', () => {
    const trail = trailFile('stop');
    const result = runSteps(
      [step(trail, 'one'), step(trail, 'two', `console.log('boom'); process.exit(3)`), step(trail, 'three')],
      () => {},
    );
    expect(result).toMatchObject({ ok: false, step: 'two' });
    expect(result.ok ? '' : result.message).toContain('boom');
    expect(result.ok ? '' : result.message).toContain('exit 3');
    expect(readFileSync(trail, 'utf8')).toBe('one;two;');
  });

  it('retries a step the given number of times and requires the file it promises', () => {
    const trail = trailFile('manifest');
    const result = runSteps(
      [step(trail, 'capture', '', { produces: join(root, 'manifest.json'), attempts: 2 }), step(trail, 'merge')],
      () => {},
    );
    expect(result).toMatchObject({ ok: false, step: 'capture' });
    expect(result.ok ? '' : result.message).toContain('manifest.json');
    expect(readFileSync(trail, 'utf8')).toBe('capture;capture;');
    expect(existsSync(join(root, 'manifest.json'))).toBe(false);
  });

  it('goes on after a step that only warns', () => {
    const trail = trailFile('warn');
    const lines: string[] = [];
    const result = runSteps([step(trail, 'index', 'process.exit(1)', { warnOnly: true }), step(trail, 'compare')], (line) =>
      lines.push(line),
    );
    expect(result).toEqual({ ok: true });
    expect(lines.join('\n')).toContain('WARN index');
    expect(readFileSync(trail, 'utf8')).toBe('index;compare;');
  });

  it('wants a PASS line and no FAIL line from a journey, whatever its exit code', () => {
    const trail = trailFile('journey');
    const run = (code: string) => runSteps([step(trail, 'journey', code, { requirePass: true })], () => {});
    expect(run(`console.log('PASS one')`)).toEqual({ ok: true });
    expect(run('')).toMatchObject({ ok: false });
    expect(run(`console.log('PASS one'); console.log('FAIL two')`)).toMatchObject({ ok: false });
  });

  it('fails a step that was killed, ran out of time or names a missing program', () => {
    const trail = trailFile('killed');
    const run = (extra: Partial<Step>, code = '') => runSteps([step(trail, 'x', code, extra)], () => {});
    expect(run({}, `process.kill(process.pid, 'SIGKILL')`)).toMatchObject({ ok: false });
    expect(run({ timeoutMs: 200 }, 'setTimeout(() => {}, 30000)')).toMatchObject({ ok: false });
    const missing = run({ command: ['zplc-no-such-program'] });
    expect(missing).toMatchObject({ ok: false });
    expect(missing.ok ? '' : missing.message).toContain('zplc-no-such-program');
  });

  it.skipIf(process.platform !== 'linux')('leaves no process of a step that ran out of time, not even a detached one', async () => {
    const pidFile = join(root, 'grandchild.pid');
    const sleep = `process.on('SIGTERM', () => {}); setTimeout(() => {}, 30000)`;
    const code =
      `const child = require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(sleep)}], ` +
      `{ detached: true, stdio: 'ignore' }); require('node:fs').writeFileSync(${JSON.stringify(pidFile)}, String(child.pid)); ` +
      sleep;
    const result = runSteps([step(trailFile('tree'), 'hang', code, { timeoutMs: 1500 })], () => {});
    const pid = Number(readFileSync(pidFile, 'utf8'));
    const alive = () => {
      try {
        return !readFileSync(`/proc/${pid}/stat`, 'utf8').includes(') Z ');
      } catch {
        return false; // it is gone, perhaps between two looks
      }
    };
    for (let wait = 0; wait < 40 && alive(); wait += 1) await Bun.sleep(50);
    const survived = alive();
    if (survived) process.kill(pid, 'SIGKILL');
    expect(survived).toBe(false);
    expect(result.ok ? '' : result.message).toContain('timed out');
  });

  it.skipIf(process.platform !== 'linux')('kills what a timed out step forks while it is being killed', () => {
    const mark = `zplc-fork-${process.pid}`;
    // below the step's own process, a shell that leaves a new sleep behind all the time, until it is killed
    const command = ['sh', '-c', `sh -c 'i=0; while [ $i -lt 2000 ]; do sleep 20 & i=$((i+1)); done; wait' & wait`];
    runSteps([{ name: 'forks', command, env: { FORK_MARK: mark }, timeoutMs: 300 }], () => {});
    const left = readdirSync('/proc').filter((pid) => {
      try {
        return /^\d+$/.test(pid) && readFileSync(`/proc/${pid}/environ`, 'utf8').includes(`FORK_MARK=${mark}`);
      } catch {
        return false;
      }
    });
    for (const pid of left) process.kill(Number(pid), 'SIGKILL');
    expect(left).toEqual([]);
  });

  it('wants the excepted failure itself from a step that must fail', () => {
    const excepted = { journey: 'J 1', reason: 'r', failure: 'timed out' };
    const run = (text: string, exit: number) => {
      const code = `console.log(${JSON.stringify(text)}); process.exit(${exit})`;
      return runSteps([step(trailFile('must'), 'x', code, { requirePass: true, excepted, mustFail: true })], () => {});
    };
    expect(run(`FAIL         J 1 (blinky, 3.1s)\n  FAILED J 1: it timed out\n${table}`, 1)).toEqual({ ok: true });
    const passed = run('PASS         J 1 (blinky, 3.1s)', 0);
    expect(passed).toMatchObject({ ok: false });
    expect(passed.ok ? '' : passed.message).toContain('P3');
    expect(run(`FAIL         J 1 (blinky, 3.1s)\n  FAILED J 1: other\n${table}`, 1)).toMatchObject({ ok: false });
  });

  it('excepts on the branch only the failure the integration head has', () => {
    const run = (failure: string, head: string | undefined, branch: string, before = '', after = '') => {
      const excepted = { journey: '21 Close: asks', reason: 'r', failure };
      const failing = (name: string, why: string, mustFail: boolean, extra = ['', '']) => {
        const text = `${extra[0]}FAIL         21 Close: asks (blinky, 3.1s)\n  FAILED 21 Close: asks: ${why}\n${extra[1]}${table}`;
        return step(trailFile('same'), name, `console.log(${JSON.stringify(text)}); process.exit(1)`, { excepted, mustFail });
      };
      const steps = [failing('branch', branch, false, [before, after])];
      if (head !== undefined) steps.unshift(failing('head', head, true));
      return runSteps(steps, () => {});
    };
    const wait = 'Timed out waiting for the dialog';
    expect(run('dialog', wait, wait)).toEqual({ ok: true });
    // the name of the journey is not its failure
    expect(run('asks', wait, wait)).toMatchObject({ ok: false, step: 'head' });
    const other = run('Timed out', wait, 'Timed out waiting for the editor');
    expect(other).toMatchObject({ ok: false, step: 'branch' });
    expect(other.ok ? '' : other.message).toContain(`integration head: ${wait}\n  here:             Timed out waiting for the editor`);
    // nothing to compare with
    expect(run('dialog', undefined, wait)).toMatchObject({ ok: false });
    // what differs between two runs of one failure
    const varies = (ms: number, port: number, folder: string) =>
      `no dialog after ${ms} ms at http://127.0.0.1:${port}/ in ${tmpdir()}/zplc-journeys-${folder}/project`;
    expect(run('dialog', varies(812, 3581, 'aB3dE9'), varies(1204.5, 41233, 'Zz81qP'))).toEqual({ ok: true });
    expect(run('dialog', 'dialog: expected 3, got 4', 'dialog: expected 3, got 5')).toMatchObject({ ok: false, step: 'branch' });
    // an error nobody caught, before the failure or after it
    const uncaught = 'error: boom\n      at stop (/repo/scripts/run-journeys.ts:10:3)\n';
    expect(run('dialog', wait, wait, '  slow wait 900 ms: the dialog\n')).toEqual({ ok: true });
    expect(run('dialog', wait, wait, uncaught)).toMatchObject({ ok: false, step: 'branch' });
    expect(run('dialog', wait, wait, '', uncaught)).toMatchObject({ ok: false, step: 'branch' });
    expect(run('dialog', wait, wait, '', 'boom\n')).toMatchObject({ ok: false, step: 'branch' });
  });

  it('excepts a journey only for its exact name and its expected failure', () => {
    const excepted = { journey: '21 Close: asks', reason: 'r', failure: 'timed out' };
    const fail = (name: string) => `FAIL         ${name} (blinky, 3.1s)`;
    const detail = (name: string, why: string) => `  FAILED ${name}: ${why}`;
    const same = [fail(excepted.journey), detail(excepted.journey, 'the dialog timed out')];
    const run = (lines: string[], exit = 1, extra: Partial<Step> = {}) => {
      const code = (text: string[], status: number) =>
        `console.log(${JSON.stringify([...text, table].join('\n'))}); process.exit(${status})`;
      const log: string[] = [];
      const result = runSteps(
        [
          step(trailFile('p3'), 'head', code(same, 1), { excepted, mustFail: true }),
          step(trailFile('p3'), 'x', code(lines, exit), { requirePass: true, excepted, ...extra }),
        ],
        (line) => log.push(line),
      );
      return { ok: result.ok, log: log.join('\n') };
    };
    const expected = run(same);
    expect(expected.ok).toBe(true);
    expect(expected.log).toContain('P3 EXCEPTION');
    expect(run(['PASS         21 Close: asks (blinky, 3.1s)'], 0).ok).toBe(true);
    expect(run([fail(excepted.journey), detail(excepted.journey, 'another message')]).ok).toBe(false);
    expect(run([...same, fail('22 Other'), detail('22 Other', 'timed out')]).ok).toBe(false);
    expect(run([fail('21 Close: asks twice'), detail('21 Close: asks twice', 'timed out')]).ok).toBe(false);
    expect(run(['NOT-POSSIBLE 21 Close: asks (blinky, 0.0s)', ...same]).ok).toBe(false);
    expect(run(same, 137).ok).toBe(false);
    expect(run(same, 1, { command: ['zplc-no-such-program'] }).ok).toBe(false);
  });

  it('keeps the mark of an outer run, so its timeout also kills the steps of a nested one', () => {
    const code = `process.exit(process.env.ZPLC_STEP_RUN.includes('outer-mark') ? 0 : 1)`;
    const own = process.env.ZPLC_STEP_RUN;
    process.env.ZPLC_STEP_RUN = 'outer-mark';
    try {
      expect(runSteps([step(trailFile('nested'), 'nested', code)], () => {})).toEqual({ ok: true });
    } finally {
      if (own === undefined) delete process.env.ZPLC_STEP_RUN;
      else process.env.ZPLC_STEP_RUN = own;
    }
  });

  it('gives a step a HOME of its own when it asks for one', () => {
    const trail = trailFile('home');
    const check = `process.exit(process.env.HOME === ${JSON.stringify(homedir())} || !process.env.ZPLC_PERSIST_ROOT ? 1 : 0)`;
    expect(runSteps([step(trail, 'isolated', check, { freshHome: true })], () => {})).toEqual({ ok: true });
  });
});
