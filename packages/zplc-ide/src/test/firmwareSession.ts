/**
 * A whole session of ZPLC's own serial code with the real firmware application on native_sim, on both links (COM-019, COM-029).
 *
 *   ZPLC_FIRMWARE_SIM=<zephyr.exe of `tools/firmware-test/run.sh app-native`> bun test --timeout 60000 ./src/test/firmwareSession.ts
 *
 * The CI runs it in the job that has the Zephyr workspace. Its name is not one of a test file so that the other jobs, which cannot build
 * the image, neither run it nor count a skip as a pass (VF-023): without the image it fails. It is not evidence of a physical board.
 */
import { afterEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileMultiTaskProject } from '../compiler';
import type { WatchVariable } from '../runtime/debugAdapter';
import { FramedSerialAdapter } from '../runtime/framedSerialAdapter';
import type { DeviceLink } from '../runtime/link/deviceLink';
import { crc32 } from '../runtime/link/frame';
import type { MessageName } from '../runtime/link/protocol.generated';
import { SerialAdapter } from '../runtime/serialAdapter';
import { plugIn, startFirmwareBoard, type FirmwareBoard } from './firmwareBoard';
import { heldProgramOf } from '../components/heldProgram';
import { askLinkQuestions, linkPrograms, type LinkPrograms } from './linkQuestions';
import { asOldCompiler, compiled, pairsBesideTheCode, twinPrograms } from './twinPrograms';

const image = process.env.ZPLC_FIRMWARE_SIM ?? '';
const SOURCE = `PROGRAM Main
VAR
  Counter : DINT;
  Divisor : INT := 1;
  Result : INT;
  Text : STRING[20] := 'hello';
END_VAR
VAR RETAIN
  Kept : DINT;
END_VAR
VAR
  Button AT %I0.0 : BOOL;
  Lamp AT %Q0.0 : BOOL;
END_VAR
Counter := Counter + 1;
Kept := Kept + 1;
Result := 100 / Divisor;
Lamp := Button;
END_PROGRAM
`;
const config = {
  schemaVersion: 2,
  name: 'Session',
  version: '1.0.0',
  target: { board: 'rpi_pico' }, // the image has the channel map of this board
  tasks: [{ name: 'Main', trigger: 'cyclic', interval_ms: 10, priority: 1, programs: ['Main.st'] }],
};
const built = compileMultiTaskProject(config as never, [{ name: 'Main.st', content: SOURCE, language: 'ST' }]);
const debug = Object.values(built.debugMap!.pou)[0]!;

const variable = (name: string): WatchVariable => {
  const [, info] = Object.entries(debug.vars).find(([key]) => key.toUpperCase() === name.toUpperCase())!;
  return { ...info, name, address: info.addr, value: null } as unknown as WatchVariable;
};
const LINKS = { text: SerialAdapter, framed: FramedSerialAdapter };

let folder = '';
let board: FirmwareBoard | null = null;
afterEach(async () => {
  await board?.stop();
  board = null;
  rmSync(folder, { recursive: true, force: true });
});

/** Waits for what the firmware does in its own time. */
async function until(what: string, holds: () => Promise<boolean> | boolean): Promise<void> {
  const end = Date.now() + 10_000;
  while (!(await holds())) {
    if (Date.now() > end) throw new Error(`it did not happen in 10 s: ${what}`);
    await Bun.sleep(20);
  }
}

const LINK_ANSWERS = join(import.meta.dir, 'fixtures/firmwareLinkAnswers.json');

describe('a session with the real firmware on native_sim, not a physical board', () => {
  it('COM-019 its answers on the device link are the recorded ones, which the double of a board gives too', async () => {
    folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
    board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
    if (process.env.ZPLC_RECORD === '1') {
      const note = 'What firmware/app on native_sim (Pico channel map) answers to linkQuestions.ts, not a physical board.';
      const programs = linkPrograms();
      const answers = await askLinkQuestions(board.port, programs);
      writeFileSync(LINK_ANSWERS, `${JSON.stringify({ note, programs, answers }, null, 2)}\n`);
      return;
    }
    const recorded = JSON.parse(readFileSync(LINK_ANSWERS, 'utf8')) as { programs: LinkPrograms; answers: Record<string, string> };
    expect(await askLinkQuestions(board.port, recorded.programs)).toEqual(recorded.answers);
  });

  it('FLW-003 a board with another program of the same size is not taken for one with the current build', async () => {
    folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
    board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
    plugIn(board.port);
    const adapter = new FramedSerialAdapter();
    adapter.disableAutoPolling = true;
    await adapter.connect();
    for (const { name, onBoard, current } of [...twinPrograms(), ...pairsBesideTheCode()]) {
      await adapter.loadProgram(onBoard);
      expect(await heldProgramOf(adapter, current), name).toBe('other');
      await adapter.loadProgram(asOldCompiler(current)); // the same program, in the file that 2.0.x made of it
      expect(await heldProgramOf(adapter, current), `${name}, by 2.0.x`).toBe('other');
      await adapter.loadProgram(current);
      expect(await heldProgramOf(adapter, current), name).toBe('current');
    }
    await adapter.disconnect();
  });

  describe('FLW-003 a deploy that is cut leaves the program of before, and the board says that one', () => {
    const io = {
      declared: 'VAR Start AT %I40.0 : BOOL; Guard AT %I40.1 : BOOL; Motor AT %Q8.0 : BOOL; END_VAR',
      config: { target: { board: 'posix' } },
    };
    const before = compiled('Motor := Start OR Guard;', io);
    const next = compiled('Motor := Start AND Guard;', io);
    const plug = async () => {
      plugIn(board!.port);
      const adapter = new FramedSerialAdapter();
      adapter.disableAutoPolling = true;
      await adapter.connect();
      return adapter;
    };
    const linkOf = (adapter: FramedSerialAdapter) => (adapter as unknown as { link: DeviceLink }).link;
    /** With Start on and Guard off the motor of `before` runs, and the one of `next` does not. */
    const motorRuns = async (adapter: FramedSerialAdapter) => {
      await adapter.start();
      await adapter.pokeN(40, new Uint8Array([1]));
      await Bun.sleep(200);
      const [motor] = await adapter.peek(0x1008, 1);
      await adapter.stop();
      return motor === 1;
    };
    const holdsTheOneOfBefore = async (adapter: FramedSerialAdapter, when: string) => {
      expect(await heldProgramOf(adapter, next), when).toBe('other');
      expect(await heldProgramOf(adapter, before), when).toBe('current');
    };
    const start = async () => {
      expect(next.length).toBe(before.length);
      folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
      board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
      return plug();
    };
    /** Every part of `next` arrives, and neither the commit nor the abort after it does. */
    const loseTheCommit = async (adapter: FramedSerialAdapter) => {
      const link = linkOf(adapter);
      const request = link.request.bind(link);
      const lost = ['PROGRAM_COMMIT', 'PROGRAM_ABORT'];
      link.request = ((name: MessageName, ...rest: [never]) =>
        lost.includes(name) ? Promise.reject(new Error('no answer')) : request(name, ...rest)) as typeof link.request;
      await expect(adapter.loadProgram(next)).rejects.toThrow('no answer');
      link.request = request;
    };

    it('the commit is lost, in the same connection', async () => {
      const adapter = await start();
      await adapter.loadProgram(before);
      await loseTheCommit(adapter);
      await holdsTheOneOfBefore(adapter, 'after the cut');
      expect(await motorRuns(adapter)).toBe(true);
      await holdsTheOneOfBefore(adapter, 'after a run');
      await adapter.disconnect();
    });

    it('the commit is lost, and a new connection asks', async () => {
      let adapter = await start();
      await adapter.loadProgram(before);
      await loseTheCommit(adapter);
      board!.unplug();
      await until('ZPLC sees the cable out', () => !adapter.connected);
      adapter = await plug();
      await holdsTheOneOfBefore(adapter, 'after the cut');
      expect(await motorRuns(adapter)).toBe(true);
      await adapter.disconnect();
    });

    it('the cable goes out after each step of the deploy', async () => {
      const PART = 64;
      const parts = Math.ceil(next.length / PART);
      let adapter = await start();
      for (let steps = 0; steps <= parts + 2; steps += 1) {
        await adapter.loadProgram(before);
        const { changing } = adapter as unknown as { changing: (run: (link: DeviceLink) => Promise<unknown>) => Promise<unknown> };
        const send = changing.bind(adapter);
        for (let step = 0; step < steps; step += 1) {
          const offset = (step - 1) * PART;
          if (step === 0) await send((link) => link.request('PROGRAM_BEGIN', { size: next.length, crc32: crc32(next) }));
          else if (step <= parts)
            await send((link) => link.request('PROGRAM_CHUNK', { offset, data: next.subarray(offset, offset + PART) }));
          else await send((link) => link.request('PROGRAM_COMMIT', {}));
          if (step <= parts) await holdsTheOneOfBefore(adapter, `after step ${step + 1}, the cable in`);
        }
        board!.unplug();
        await until('ZPLC sees the cable out', () => !adapter.connected);
        adapter = await plug();
        if (steps <= parts + 1) await holdsTheOneOfBefore(adapter, `the cable out after ${steps} steps`);
        else expect(await heldProgramOf(adapter, next)).toBe('current');
      }
      expect(await motorRuns(adapter)).toBe(false); // the last round did store it
      await adapter.disconnect();
    });

    it('a deploy that the board refuses', async () => {
      const adapter = await start();
      await adapter.loadProgram(before);
      const damaged = next.slice();
      damaged[damaged.length - 1]! ^= 0xff;
      await expect(adapter.loadProgram(damaged)).rejects.toThrow();
      await holdsTheOneOfBefore(adapter, 'after the refusal');
      await adapter.reset();
      await holdsTheOneOfBefore(adapter, 'after a reset');
      await adapter.disconnect();
    });
  });

  describe('COM-029 a deploy by the text link counts only when the board says that it has every byte', () => {
    const io = {
      declared: 'VAR Start AT %I40.0 : BOOL; Guard AT %I40.1 : BOOL; Motor AT %Q8.0 : BOOL; END_VAR',
      config: { target: { board: 'posix' } },
    };
    const before = compiled('Motor := Start OR Guard;', io);
    const next = compiled('Motor := Start AND Guard;', io);
    const PART = 16;
    const parts = Math.ceil(next.length / PART);

    /** The port of the board with a line that damages: `on` can change what ZPLC types, and hold back what the board says. */
    function damaged(port: SerialPort) {
      const on: { typed: (line: string) => string; hold: boolean } = { typed: (line) => line, hold: false };
      const held: Uint8Array[] = [];
      let toZplc: ReadableStreamDefaultController<Uint8Array> | undefined;
      let writable: WritableStream<Uint8Array> | null = null;
      let readable: ReadableStream<Uint8Array> | null = null;
      const line = Object.create(port) as SerialPort;
      Object.defineProperties(line, {
        open: {
          value: async (options: never) => {
            await port.open(options);
            const writer = port.writable!.getWriter();
            const decoder = new TextDecoder();
            writable = new WritableStream({
              write: (chunk) => writer.write(new TextEncoder().encode(on.typed(decoder.decode(chunk)))),
            });
            const reader = port.readable!.getReader();
            readable = new ReadableStream({ start: (controller) => void (toZplc = controller), cancel: () => reader.cancel() });
            void (async () => {
              for (let read = await reader.read(); !read.done; read = await reader.read())
                if (on.hold) held.push(read.value);
                else toZplc!.enqueue(read.value);
            })().catch((error) => toZplc!.error(error));
          },
        },
        writable: { get: () => writable },
        readable: { get: () => readable },
      });
      const release = () => {
        on.hold = false;
        for (const chunk of held.splice(0)) toZplc!.enqueue(chunk);
      };
      return { line, on, release };
    }

    const start = async () => {
      folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
      board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
      const wire = damaged(board.port);
      plugIn(wire.line);
      const adapter = new SerialAdapter();
      adapter.disableAutoPolling = true;
      await adapter.connect();
      await adapter.loadProgram(before);
      return { adapter, ...wire };
    };
    /** With Start on and Guard off the motor of `before` runs, and the one of `next` does not. */
    const runs = async (adapter: SerialAdapter): Promise<'before' | 'next'> => {
      await adapter.start();
      await adapter.pokeN(40, new Uint8Array([1]));
      await Bun.sleep(200);
      const [motor] = await adapter.peek(0x1008, 1);
      await adapter.stop();
      return motor === 1 ? 'before' : 'next';
    };
    /** Damages the part `index` (from 0) of the next deploy alone. */
    const damagePart = (on: { typed: (line: string) => string }, index: number, how: (line: string) => string) => {
      let seen = -1;
      on.typed = (line) => (/^zplc (sched )?data /.test(line) && (seen += 1) === index ? how(line) : line);
    };
    const without = (characters: number) => (line: string) => line.replace(new RegExp(`[0-9a-f]{${characters}}(?=\\s*$)`), '');

    const DAMAGE: Array<[string, (line: string) => string]> = [
      ['one character lost', without(1)],
      ['two characters lost', without(2)],
      ['the part sent twice', (line) => line + line],
    ];
    const WHERE: Array<[string, number]> = [
      ['the first', 0],
      ['a middle', Math.floor(parts / 2)],
      ['the last', parts - 1],
    ];
    for (const [what, how] of DAMAGE)
      for (const [which, index] of WHERE)
        it(`${what} in ${which} part: the deploy fails, and the board holds the program of before`, async () => {
          const { adapter, on } = await start();
          expect(next.length).toBe(before.length);
          damagePart(on, index, how);
          // the last part sent twice: the first of the two stored the program, and that answer is the one that counts
          if (what === 'the part sent twice' && index === parts - 1) {
            await adapter.loadProgram(next);
            expect(await runs(adapter)).toBe('next');
          } else {
            await expect(adapter.loadProgram(next)).rejects.toThrow();
            expect(await runs(adapter)).toBe('before');
          }
          on.typed = (line) => line;
          await adapter.loadProgram(next); // and a new deploy starts from nothing
          expect(await runs(adapter)).toBe('next');
          await adapter.disconnect();
        });

    it('a digit of the size lost: the deploy fails before the first part', async () => {
      const { adapter, on } = await start();
      const typed: string[] = [];
      on.typed = (line) => {
        typed.push(line);
        return line.replace(/^(zplc (?:sched )?load \d+)\d/, '$1');
      };
      await expect(adapter.loadProgram(next)).rejects.toThrow('Ready to receive');
      expect(typed.filter((line) => line.includes('data'))).toEqual([]);
      on.typed = (line) => line;
      expect(await runs(adapter)).toBe('before');
      await adapter.disconnect();
    });

    it('an answer that comes after ZPLC gave up is not the answer of the next deploy', async () => {
      const { adapter, on, release } = await start();
      damagePart(on, 1, (line) => {
        on.hold = true;
        return without(1)(line); // the late answer is an ERROR, and the next deploy must not take it as its own
      });
      await expect(adapter.loadProgram(next)).rejects.toThrow('timeout');
      on.typed = (line) => line;
      setTimeout(release, 300); // while the next deploy waits for its first answer
      await adapter.loadProgram(next);
      expect(await runs(adapter)).toBe('next');
      await adapter.disconnect();
    });

    it('a program that came by the text link is named on the framed link by its own CRC-32', async () => {
      const { adapter } = await start();
      await adapter.loadProgram(next);
      await adapter.disconnect();
      plugIn(board!.port);
      const framed = new FramedSerialAdapter();
      framed.disableAutoPolling = true;
      await framed.connect();
      expect(await framed.heldProgram()).toEqual({ loaded: true, size: next.length, crc32: crc32(next) });
      await framed.disconnect();
    });

    it('the answer of a memory read that ZPLC gave up on is not that of the next read', async () => {
      const { adapter, on, release } = await start();
      await adapter.pokeN(40, new Uint8Array([1]));
      on.hold = true;
      await expect(adapter.peek(0x1008, 1)).rejects.toThrow('timeout');
      setTimeout(release, 300);
      expect([...(await adapter.peek(40, 1))]).toEqual([1]);
      expect([...(await adapter.peek(0x1008, 1))]).toEqual([0]);
      await adapter.disconnect();
    });

    it('a shell with its echo off answers again after one answer that was missed', async () => {
      const { adapter, on, release } = await start();
      await adapter.sendRaw('shell echo off\r\n');
      await Bun.sleep(300);
      expect((await adapter.getStatus()).state).toBe('idle');
      on.hold = true;
      await expect(adapter.getStatus(200)).rejects.toThrow('timeout');
      release();
      expect((await adapter.getStatus(3000)).state).toBe('idle');
      expect(await runs(adapter)).toBe('before');
      await adapter.disconnect();
    });

    it('the cable goes out before the last part: the deploy fails, and the board holds the program of before', async () => {
      const { adapter, on } = await start();
      damagePart(on, parts - 1, () => {
        board!.unplug();
        return '';
      });
      await expect(adapter.loadProgram(next)).rejects.toThrow();
      await until('ZPLC sees the cable out', () => !adapter.connected);
      plugIn(board!.port);
      const again = new SerialAdapter();
      again.disableAutoPolling = true;
      await again.connect();
      expect(await runs(again)).toBe('before');
      await again.disconnect();
    });
  });

  for (const [link, Adapter] of Object.entries(LINKS)) {
    it(`${link}: connect, deploy, run, watch, force, breakpoint, step, fault, reset, reconnect, power cycle`, async () => {
      expect(image, 'ZPLC_FIRMWARE_SIM must name the image of `tools/firmware-test/run.sh app-native`').not.toBe('');
      folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
      const flash = join(folder, 'flash.bin');
      const told: string[] = [];
      const plug = async () => {
        plugIn(board!.port);
        const adapter = new Adapter();
        adapter.disableAutoPolling = true;
        adapter.setEventHandlers({
          onBreakpointHit: (pc) => told.push(`breakpoint ${pc}`),
          onStepComplete: (pc) => told.push(`step ${pc}`),
        });
        await adapter.connect();
        return adapter;
      };
      const values = async (adapter: SerialAdapter, ...names: string[]) =>
        (await adapter.readWatchVariables(names.map(variable))).map((read) => read.value);
      const stateOf = async (adapter: SerialAdapter) => (await adapter.getRuntimeSnapshot()).state as string;

      board = await startFirmwareBoard(image, flash);
      let adapter = await plug();
      expect(adapter instanceof FramedSerialAdapter ? adapter.framed : 'text').toBe(link === 'framed' ? true : 'text');
      expect((await adapter.getSystemInfo())?.board).toBe('native_sim');
      await expect(adapter.start()).rejects.toThrow(); // nothing to run yet

      await adapter.loadProgram(built.zplcFile);
      await adapter.start();
      await until('the counter moves', async () => Number((await values(adapter, 'Counter'))[0]) > 2);
      expect(await values(adapter, 'Result', 'Text', 'Button', 'Lamp')).toEqual([100, 'hello', false, false]);

      const lamp = variable('Lamp').address;
      await adapter.forceValue(lamp, new Uint8Array([1]));
      expect(await adapter.listForcedValues()).toHaveLength(1);
      await until('the forced output is on', async () => (await adapter.getOPI(0)) === 1);
      await adapter.clearForcedValue(lamp);
      await until('the released output follows the program', async () => (await adapter.getOPI(0)) === 0);

      const [, second] = [...new Set(debug.sourceMap.map((entry) => entry.pc))].sort((a, b) => a - b);
      expect(await adapter.setBreakpoint(second!)).toBe(true);
      await until('the breakpoint holds the program', async () => (await stateOf(adapter)) === 'paused');
      expect((await adapter.getInfo()).pc).toBe(second!);
      if (link === 'framed') await until('ZPLC is told', () => told.includes(`breakpoint ${second}`));
      if (link === 'framed')
        for (const again of [() => adapter.resume(), () => adapter.stop().then(() => adapter.start()), () => adapter.resume()]) {
          // the program stands there again before the firmware looks at its state, so no event says it
          told.length = 0;
          await again();
          await until(
            'ZPLC shows it paused at the breakpoint again',
            () => adapter.state === 'paused' && told.includes(`breakpoint ${second}`),
          );
        }
      await adapter.step();
      await until('the step ends', () => told.some((line) => line.startsWith('step ')));
      const stepped = Number(told.find((line) => line.startsWith('step '))!.slice(5));
      expect(stepped).toBe((await adapter.getInfo()).pc);
      expect(stepped).toBeGreaterThan(second!); // a step of the firmware is the rest of the scan, not one line
      await adapter.removeBreakpoint(second!);
      await adapter.resume();
      await until('it runs again', async () => (await stateOf(adapter)) === 'running');

      await adapter.stop();
      const [stored] = await values(adapter, 'Kept');
      expect(Number(stored)).toBeGreaterThan(0);
      await adapter.reset();
      expect(await values(adapter, 'Kept', 'Counter')).toEqual([stored, 0]);

      await adapter.start();
      await until('it counts on', async () => Number((await values(adapter, 'Kept'))[0]) > Number(stored) + 2);
      await adapter.pokeN(variable('Divisor').address, new Uint8Array([0, 0]));
      await until('the division by zero is a fault', async () => (await stateOf(adapter)) === 'error');
      await expect(adapter.start()).rejects.toThrow();
      await adapter.reset();
      expect(await stateOf(adapter)).toBe('idle');
      expect(await values(adapter, 'Kept')).toEqual([stored]); // a fault stores nothing: the last record comes back

      const same = link === 'framed' ? { loaded: true, size: built.zplcFile.length, crc32: crc32(built.zplcFile) } : null;
      expect(await adapter.heldProgram()).toEqual(same);
      const damaged = built.zplcFile.slice();
      damaged[damaged.length - 1]! ^= 0xff;
      await expect(adapter.loadProgram(damaged)).rejects.toThrow();
      expect(await adapter.heldProgram()).toEqual(same);
      await adapter.start(); // the program it held is still there

      board.unplug();
      await until('ZPLC sees the cable out', () => !adapter.connected);
      adapter = await plug();
      expect(adapter.state).toBe('running');
      await adapter.stop();
      const [kept] = await values(adapter, 'Kept');
      await adapter.disconnect();

      await board.stop();
      board = await startFirmwareBoard(image, flash);
      adapter = await plug();
      expect(await values(adapter, 'Kept')).toEqual([kept]);
      expect(await adapter.heldProgram()).toEqual(same); // after a power cycle too
      await adapter.start();
      await until('it goes on from what it kept', async () => Number((await values(adapter, 'Kept'))[0]) > Number(kept));
      await adapter.disconnect();
    });
  }
});
