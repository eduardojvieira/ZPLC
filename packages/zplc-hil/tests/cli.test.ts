import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';

import { main } from '../src/cli';
import type { CliDeps } from '../src/cli';
import type { HumanIo } from '../src/guard';
import { HostRuntimeLink } from '../src/hostLink';
import { validate } from '../src/record';
import { FakeLink } from './fakeLink';
import { itNative, nativeRuntime } from './nativeGuard';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const WORKSPACE = join(ROOT, 'packages/zplc-ide/projects/motor_start_stop');
const SCENARIO = join(WORKSPACE, 'tests/motor-start-stop.scenario.json');

function person(answers: string[], interactive = true): HumanIo & { said: string[] } {
  const said: string[] = [];
  return {
    interactive,
    said,
    say: (text) => {
      said.push(text);
    },
    ask: (prompt) => {
      said.push(prompt);
      return Promise.resolve(answers.shift() ?? '');
    },
  };
}

function deps(io: HumanIo, extra: Partial<CliDeps> = {}): CliDeps & { errors: string[] } {
  const errors: string[] = [];
  return {
    io,
    stderr: (text) => {
      errors.push(text);
    },
    env: {},
    errors,
    ...extra,
  };
}

const RUN = ['run', '--board', 'rpi_pico', '--workspace', WORKSPACE, '--scenario', SCENARIO];

describe('the hardware scenario command (HIL-003)', () => {
  test('without an interactive terminal it exits 2 with the reason, and opens nothing', async () => {
    let opened = false;
    const context = deps(person([], false), {
      openLink: () => {
        opened = true;
        return Promise.resolve(new FakeLink());
      },
    });
    expect(await main(RUN, context)).toBe(2);
    expect(context.errors.join('\n')).toContain('interactive terminal');
    expect(opened).toBe(false);
  });

  test('a missing argument, an unknown one and a link it does not know are usage errors', async () => {
    expect(await main(['run', '--board', 'rpi_pico'], deps(person([])))).toBe(2);
    expect(await main([...RUN, '--yes-i-am-at-the-bench'], deps(person([])))).toBe(2);
    expect(await main([...RUN, '--link', 'wifi'], deps(person([])))).toBe(2);
  });

  test('the person must type what the device reports before anything runs, and the link is closed when they do not', async () => {
    const link = new FakeLink();
    const context = deps(person(['Ana', 'rpi_pico', 'rpi_pico']), { openLink: () => Promise.resolve(link) });
    expect(await main(RUN, context)).toBe(2);
    expect(context.errors.join('\n')).toContain('was not confirmed');
    expect(link.calls).not.toContain('start');
    expect(link.calls).toContain('close');
  });

  itNative(
    'a person who confirms both physical steps runs the scenario, and the record names the typed identity and is valid',
    async () => {
      const directory = await mkdtemp(join(tmpdir(), 'zplc-hil-cli-'));
      const io = person(['Ana', 'native_posix', 'native_posix']);
      try {
        const link = await HostRuntimeLink.open(nativeRuntime);
        const context = deps(io, { openLink: () => Promise.resolve(link), env: { ZPLC_NATIVE_SIM_BIN: nativeRuntime } });
        const code = await main([...RUN, '--record-dir', directory, '--tolerance-ms', '10000'], context);
        expect(context.errors).toEqual([]);
        expect(code).toBe(0);
        const [file] = await readdir(directory);
        const record = JSON.parse(await readFile(join(directory, file!), 'utf8')) as {
          evidence: string;
          result: string;
          operator: { name: string };
          steps: Array<{ id: string; confirmed_identity?: string; kind: string }>;
          scenario: { tolerance_ms: number };
        };
        expect(validate(record)).toEqual([]);
        expect(record.evidence).toBe('host-runtime');
        expect(record.result).toBe('pass');
        expect(record.operator.name).toBe('Ana');
        expect(record.scenario.tolerance_ms).toBe(10000);
        expect(record.steps.filter((step) => step.kind === 'physical').map((step) => [step.id, step.confirmed_identity])).toEqual([
          ['confirm-identity', 'native_posix'],
          ['safe-to-drive', 'native_posix'],
        ]);
        expect(record.steps.map((step) => step.id)).toEqual(['handshake', 'confirm-identity', 'safe-to-drive', 'scenario', 'release']);
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
    120_000,
  );

  test(
    'a run voided by the timing tolerance still writes its record, with the void result, the tolerance and the ticks ' + '(HIL-002.03)',
    async () => {
      const directory = await mkdtemp(join(tmpdir(), 'zplc-hil-cli-'));
      try {
        const link = new FakeLink();
        link.tickPerStatus = 40;
        const context = deps(person(['Ana', 'fake_board', 'fake_board']), { openLink: () => Promise.resolve(link) });
        const code = await main([...RUN, '--board', 'fake_board', '--record-dir', directory, '--tolerance-ms', '1'], context);
        expect(code).toBe(1);
        expect(context.errors.join('\n')).toContain('the run is void');
        const [file] = await readdir(directory);
        const record = JSON.parse(await readFile(join(directory, file!), 'utf8')) as {
          result: string;
          scenario: { tolerance_ms: number };
          steps: Array<{ id: string; result: string; detail?: string }>;
          measurements: { tolerance_semantics: string; void: boolean; ticks: Array<{ atMs: number; lateMs: number }> };
        };
        expect(validate(record)).toEqual([]);
        expect(record.result).toBe('fail');
        expect(record.scenario.tolerance_ms).toBe(1);
        expect(record.steps.find((step) => step.id === 'scenario')).toMatchObject({ result: 'error' });
        expect(record.steps.find((step) => step.id === 'scenario')?.detail).toContain('void');
        expect(record.steps.map((step) => step.id)).toContain('release');
        expect(record.measurements.void).toBe(true);
        expect(record.measurements.tolerance_semantics).toBe('lateness-bound');
        expect(record.measurements.ticks.length).toBeGreaterThan(0);
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
    120_000,
  );

  test('the image hash the device reports is in the record, without --firmware-image (HIL-002.07)', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'zplc-hil-cli-'));
    try {
      const link = new FakeLink();
      link.tickPerStatus = 40;
      const hash = 'ab'.repeat(32);
      link.identity = () => Promise.resolve({ board: 'fake_board', raw: { board: 'fake_board', image_sha256: hash } });
      const context = deps(person(['Ana', 'fake_board', 'fake_board']), { openLink: () => Promise.resolve(link) });
      await main([...RUN, '--board', 'fake_board', '--record-dir', directory, '--tolerance-ms', '1'], context);
      const [file] = await readdir(directory);
      const record = JSON.parse(await readFile(join(directory, file!), 'utf8')) as { firmware: { image_sha256?: string } };
      expect(record.firmware.image_sha256).toBe(hash);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 120_000);
});

describe('when the program could not be confirmed stopped', () => {
  async function recordOf(directory: string): Promise<{
    result: string;
    steps: Array<{ id: string; result: string; detail?: string }>;
  }> {
    const [file] = await readdir(directory);
    return JSON.parse(await readFile(join(directory, file!), 'utf8')) as {
      result: string;
      steps: Array<{ id: string; result: string; detail?: string }>;
    };
  }

  test('the last line of stderr says in capitals that it may still be running, and the record and exit code say it failed', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'zplc-hil-cli-'));
    try {
      const link = new FakeLink();
      link.tickPerStatus = 40;
      link.fail.add('stop');
      const context = deps(person(['Ana', 'fake_board', 'fake_board']), { openLink: () => Promise.resolve(link) });
      const code = await main([...RUN, '--board', 'fake_board', '--record-dir', directory, '--tolerance-ms', '100000'], context);
      expect(code).not.toBe(0);
      expect(context.errors.join('\n')).toContain('THE PROGRAM MAY STILL BE RUNNING');
      expect(context.errors.at(-1)).toContain('THE PROGRAM MAY STILL BE RUNNING');
      expect(context.errors.join('\n')).toMatch(/power off.*outputs/i);
      const record = await recordOf(directory);
      expect(record.result).toBe('fail');
      const release = record.steps.find((step) => step.id === 'release');
      expect(release?.result).toBe('fail');
      expect(release?.detail).toContain('THE PROGRAM MAY STILL BE RUNNING');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 120_000);

  test('after an abort the warning is still the last line although the error shows only the first error', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'zplc-hil-cli-'));
    try {
      const controller = new AbortController();
      const link = new FakeLink();
      link.tickPerStatus = 40;
      link.fail.add('stop');
      const status = link.status.bind(link);
      let aborted = false;
      link.status = async () => {
        if (!aborted) {
          aborted = true;
          queueMicrotask(() => controller.abort());
        }
        return status();
      };
      const context = deps(person(['Ana', 'fake_board', 'fake_board']), {
        openLink: () => Promise.resolve(link),
        signal: controller.signal,
      });
      const code = await main([...RUN, '--board', 'fake_board', '--record-dir', directory, '--tolerance-ms', '100000'], context);
      expect(code).not.toBe(0);
      expect(context.errors.at(-1)).toContain('THE PROGRAM MAY STILL BE RUNNING');
      const record = await recordOf(directory);
      expect(record.result).toBe('fail');
      expect(record.steps.find((step) => step.id === 'scenario')?.result).toBe('error');
      expect(record.steps.find((step) => step.id === 'release')?.detail).toContain('THE PROGRAM MAY STILL BE RUNNING');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 120_000);

  test('after another error the warning is still printed, although only the first error is said', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'zplc-hil-cli-'));
    try {
      const link = new FakeLink();
      link.tickPerStatus = 40;
      link.fail.add('start');
      link.fail.add('stop');
      const context = deps(person(['Ana', 'fake_board', 'fake_board']), { openLink: () => Promise.resolve(link) });
      const code = await main([...RUN, '--board', 'fake_board', '--record-dir', directory, '--tolerance-ms', '100000'], context);
      expect(code).not.toBe(0);
      expect(context.errors.join('\n')).toContain('start failed');
      expect(context.errors.at(-1)).toContain('THE PROGRAM MAY STILL BE RUNNING');
      const record = await recordOf(directory);
      expect(record.result).toBe('fail');
      expect(record.steps.find((step) => step.id === 'release')?.result).toBe('fail');
      expect(record.steps.find((step) => step.id === 'release')?.detail).toContain('THE PROGRAM MAY STILL BE RUNNING');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 120_000);
});

describe('every way out stops the board', () => {
  function deferred<T = void>(): { promise: Promise<T>; resolve: (value: T) => void } {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }

  test('a first Ctrl+C stops the board, and a second one says that Stop is in progress and does not cut it', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'zplc-hil-cli-'));
    try {
      const link = new FakeLink();
      link.tickPerStatus = 40;
      const started = deferred();
      const stopEntered = deferred();
      const gate = deferred();
      const start = link.start.bind(link);
      link.start = async () => {
        await start();
        started.resolve();
      };
      const stop = link.stop.bind(link);
      link.stop = async () => {
        stopEntered.resolve();
        await gate.promise;
        return stop();
      };
      const before = process.listenerCount('SIGINT');
      const context = deps(person(['Ana', 'fake_board', 'fake_board']), { openLink: () => Promise.resolve(link) });
      const running = main([...RUN, '--board', 'fake_board', '--record-dir', directory, '--tolerance-ms', '100000'], context);
      await started.promise;
      process.emit('SIGINT');
      expect(context.errors.join('\n')).toMatch(/stopping/i);
      await stopEntered.promise;
      process.emit('SIGINT');
      expect(context.errors.join('\n')).toMatch(/stop is in progress/i);
      gate.resolve();
      expect(await running).not.toBe(0);
      expect(link.running).toBe(false);
      expect(process.listenerCount('SIGINT')).toBe(before);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 120_000);

  for (const signal of ['SIGTERM', ...(process.platform === 'win32' ? [] : ['SIGHUP'])] as NodeJS.Signals[]) {
    test(`${signal} stops the board and releases it`, async () => {
      const directory = await mkdtemp(join(tmpdir(), 'zplc-hil-cli-'));
      const cleanup = new AbortController();
      try {
        const link = new FakeLink();
        link.tickPerStatus = 1;
        const started = deferred();
        const stopEntered = deferred();
        const start = link.start.bind(link);
        link.start = async () => {
          await start();
          started.resolve();
        };
        const stop = link.stop.bind(link);
        link.stop = async () => {
          stopEntered.resolve();
          return stop();
        };
        const context = deps(person(['Ana', 'fake_board', 'fake_board']), {
          openLink: () => Promise.resolve(link),
          signal: cleanup.signal,
        });
        const running = main([...RUN, '--board', 'fake_board', '--record-dir', directory, '--tolerance-ms', '100000'], context);
        await started.promise;
        process.emit(signal);
        const stopped = await Promise.race([
          stopEntered.promise.then(() => true),
          new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 300)),
        ]);
        if (!stopped) cleanup.abort();
        expect(await running).not.toBe(0);
        expect(stopped).toBe(true);
        expect(link.running).toBe(false);
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    }, 120_000);
  }
});


describe('the stop warning and the signal handlers during the release', () => {
  function deferred<T = void>(): { promise: Promise<T>; resolve: (value: T) => void } {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }

  test('the capitals appear as soon as Stop fails, before the release of the forces is tried', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'zplc-hil-cli-'));
    const gate = deferred();
    try {
      const link = new FakeLink();
      link.tickPerStatus = 40;
      link.fail.add('stop');
      const entered = deferred();
      link.clearForces = async () => {
        entered.resolve();
        await gate.promise;
      };
      const context = deps(person(['Ana', 'fake_board', 'fake_board']), { openLink: () => Promise.resolve(link) });
      const running = main([...RUN, '--board', 'fake_board', '--record-dir', directory, '--tolerance-ms', '100000'], context);
      await entered.promise;
      expect(context.errors.join('\n')).toContain('THE PROGRAM MAY STILL BE RUNNING');
      gate.resolve();
      await running;
    } finally {
      gate.resolve();
      await rm(directory, { recursive: true, force: true });
    }
  }, 120_000);

  test('the signal handlers stay until the last line, including the warning, is out', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'zplc-hil-cli-'));
    try {
      const before = process.listenerCount('SIGINT');
      const link = new FakeLink();
      link.tickPerStatus = 40;
      link.fail.add('stop');
      let listenersAtWarning = -1;
      const errors: string[] = [];
      const context = deps(person(['Ana', 'fake_board', 'fake_board']), {
        openLink: () => Promise.resolve(link),
        stderr: (text) => {
          if (text.includes('THE PROGRAM MAY STILL BE RUNNING')) listenersAtWarning = process.listenerCount('SIGINT');
          errors.push(text);
        },
      });
      await main([...RUN, '--board', 'fake_board', '--record-dir', directory, '--tolerance-ms', '100000'], context);
      expect(listenersAtWarning).toBe(before + 1);
      expect(process.listenerCount('SIGINT')).toBe(before);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 120_000);
});


describe('a hardware record refuses a board, a dirty image and another commit', () => {
  const HEAD = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const PICO = 'rpi_pico/rp2040';

  async function runWith(link: FakeLink, board: string, directory: string) {
    const context = deps(person(['Ana', 'rpi_pico', 'rpi_pico']), { openLink: () => Promise.resolve(link) });
    const code = await main([...RUN, '--board', board, '--record-dir', directory, '--tolerance-ms', '100000'], context);
    return { code, errors: context.errors.join('\n'), files: await readdir(directory) };
  }

  function serialLink(overrides: { commit?: string; dirty?: boolean; target?: string } = {}): FakeLink {
    const link = new FakeLink();
    (link as { kind: string }).kind = 'serial';
    link.tickPerStatus = 40;
    link.identity = () =>
      Promise.resolve({
        board: 'rpi_pico',
        raw: { board: 'rpi_pico' },
        build: {
          version: '2.0.1',
          commit: overrides.commit ?? HEAD,
          dirty: overrides.dirty ?? false,
          board: overrides.target ?? PICO,
          abiMajor: 1,
          abiMinor: 0,
          draftCounter: 6,
          optionsHash: '00000000',
          options: 'none',
        },
      });
    return link;
  }

  test('a board that is not the one of --board is refused at the start, with no record', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'zplc-hil-cli-'));
    try {
      const result = await runWith(serialLink(), 'esp32s3_devkitc', directory);
      expect(result.code).toBe(2);
      expect(result.errors).toMatch(/built for rpi_pico\/rp2040.*esp32s3_devkitc/);
      expect(result.files).toEqual([]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 120_000);

  test('a dirty firmware image is refused at the start, with no record', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'zplc-hil-cli-'));
    try {
      const result = await runWith(serialLink({ dirty: true }), 'rpi_pico', directory);
      expect(result.code).toBe(2);
      expect(result.errors).toMatch(/dirty tree/);
      expect(result.files).toEqual([]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 120_000);

  test('firmware from another commit than the checkout is refused at the start, with no record', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'zplc-hil-cli-'));
    try {
      const result = await runWith(serialLink({ commit: 'f'.repeat(40) }), 'rpi_pico', directory);
      expect(result.code).toBe(2);
      expect(result.errors).toMatch(/firmware commit f{40}.*checkout is/);
      expect(result.files).toEqual([]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 120_000);
});


describe('a scenario whose short ticks would make the input refresh late is refused at the start', () => {
  test('100 ms ticks over more than 12 s are refused with the reason and nothing is opened', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'zplc-hil-cli-'));
    try {
      const scenario = join(directory, 'short-ticks.json');
      await writeFile(
        scenario,
        JSON.stringify({
          schemaVersion: 1,
          id: 'ShortTicks',
          tickMs: 100,
          durationMs: 13_000,
          events: [],
          expectations: [{ kind: 'AT', atMs: 13_000, condition: { 'Motor.Forward': false } }],
        }),
      );
      const link = new FakeLink();
      link.tickPerStatus = 40;
      const context = deps(person(['Ana', 'fake_board', 'fake_board']), { openLink: () => Promise.resolve(link) });
      const code = await main(
        ['run', '--board', 'fake_board', '--workspace', WORKSPACE, '--scenario', scenario, '--record-dir', directory],
        context,
      );
      expect(code).toBe(2);
      expect(context.errors.join('\n')).toMatch(/ticks of 100 ms or less.*more than 12 s/i);
      expect(link.calls).toEqual([]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 120_000);

  test('100 ms ticks over 200 ms and 200 ms ticks over 13 s are not refused for that reason', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'zplc-hil-cli-'));
    try {
      for (const [tickMs, durationMs] of [
        [100, 200],
        [200, 13_000],
      ] as const) {
        const scenario = join(directory, `ok-${tickMs}.json`);
        await writeFile(
          scenario,
          JSON.stringify({
            schemaVersion: 1,
            id: `Ok${tickMs}`,
            tickMs,
            durationMs,
            events: [],
            expectations: [{ kind: 'AT', atMs: durationMs, condition: { 'Motor.Forward': false } }],
          }),
        );
        const link = new FakeLink();
        link.tickPerStatus = 40;
        const context = deps(person(['Ana', 'fake_board', 'fake_board']), { openLink: () => Promise.resolve(link) });
        await main(
          ['run', '--board', 'fake_board', '--workspace', WORKSPACE, '--scenario', scenario, '--record-dir', directory],
          context,
        );
        expect(context.errors.join('\n')).not.toMatch(/ticks of 100 ms or less/);
        expect(link.calls).toContain('start');
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 120_000);
});

describe('the serial runtime limit ends the command before a port opens', () => {
  test('on Linux under Bun the command says why and exits 2', async () => {
    const context = deps(person(['Ana']));
    const code = await main(RUN, context);
    expect(code).toBe(2);
    expect(context.errors.join('\n')).toMatch(/cannot open a serial port on Linux with Bun.*before it opens the port/);
  });
});
