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
import { SPOIL_LINE, checkedLine } from '../runtime/shellText';
import { BoardStillForcesError } from '../runtime/sharedByte';
import { shellLine } from './shellLine';
import { runChecked } from '../runtime/checkedCommand';
import { damaged, plugIn, startFirmwareBoard, type FirmwareBoard } from './firmwareBoard';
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

  it('force: on the text link a board release found at a status pass tells the page to read the list again', async () => {
    folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
    board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
    plugIn(board.port);
    const adapter = new SerialAdapter();
    adapter.disableAutoPolling = true;
    await adapter.connect();
    let count = 0;
    adapter.setEventHandlers({ onForcesMayHaveChanged: () => (count += 1) });
    await adapter.forceValue(0x1000, new Uint8Array([1]));
    await adapter.getRuntimeSnapshot();
    expect(count).toBe(0);
    await adapter.sendRaw('zplc dbg force clear 0x1000\r\n');
    const end = Date.now() + 3000;
    while (count === 0 && Date.now() < end) {
      await Bun.sleep(50);
      await adapter.getRuntimeSnapshot();
    }
    expect(count).toBeGreaterThan(0);
    expect(await adapter.listForcedValues()).toEqual([]);
    await adapter.disconnect();
  });

  it('force: a deploy on a board that still holds old forces passes and clears them', async () => {
    folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
    board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
    plugIn(board.port);
    const first = new FramedSerialAdapter();
    first.disableAutoPolling = true;
    await first.connect();
    expect(first.framed).toBe(true);
    await first.loadProgram(
      compiled('Lamp := TRUE;', {
        declared: 'VAR Lamp AT %Q0.0 : BOOL; END_VAR',
      }),
    );
    await first.forceValue(0x1000, new Uint8Array([0]));
    board.unplug();
    await until('ZPLC sees the cable out', () => !first.connected);
    plugIn(board.port);
    const second = new FramedSerialAdapter();
    second.disableAutoPolling = true;
    await second.connect();
    expect(second.framed).toBe(true);
    await second.loadProgram(
      compiled('Lamp := FALSE;', {
        declared: 'VAR Lamp AT %Q0.0 : BOOL; END_VAR',
      }),
    );
    expect(await second.listForcedValues()).toEqual([]);
    await second.disconnect();
  });

  it('force: after a lost link the board still holds its forces, and a new force is refused until they are released', async () => {
    folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
    board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
    plugIn(board.port);
    const first = new FramedSerialAdapter();
    first.disableAutoPolling = true;
    await first.connect();
    expect(first.framed).toBe(true);
    await first.loadProgram(
      compiled('Lamp := TRUE;', {
        declared: 'VAR Lamp AT %Q0.0 : BOOL; END_VAR',
      }),
    );
    await first.start();
    await first.forceValue(0x1000, new Uint8Array([0]));
    board.unplug();
    await until('ZPLC sees the cable out', () => !first.connected);
    plugIn(board.port);
    const second = new FramedSerialAdapter();
    second.disableAutoPolling = true;
    await second.connect();
    expect(second.framed).toBe(true);
    expect((await second.listForcedValues()).map((entry) => entry.bytesHex)).toEqual(['00']);
    const error = await second.forceValue(0x1000, new Uint8Array([1])).then(
      () => null,
      (cause: Error) => cause,
    );
    expect(error).toBeInstanceOf(BoardStillForcesError);
    expect(error?.message).toContain('still holds 1 force');
    let count = 0;
    second.setEventHandlers({ onForcesMayHaveChanged: () => (count += 1) });
    await second.clearAllForcedValues();
    expect(await second.listForcedValues()).toEqual([]);
    expect(count).toBeGreaterThan(0);
    await second.forceValue(0x1000, new Uint8Array([1]));
    expect((await second.listForcedValues()).map((entry) => entry.bytesHex)).toEqual(['01']);
    await second.disconnect();
  });

  it('session: a framed force stays while the Terminal is open past 30 s, kept by the keepalive', async () => {
    folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
    board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
    plugIn(board.port);
    const adapter = new FramedSerialAdapter();
    adapter.disableAutoPolling = true;
    adapter.linkRequestTimeoutMs = 1200;
    await adapter.connect();
    expect(adapter.framed).toBe(true);
    await adapter.loadProgram(
      compiled('Lamp := TRUE;', {
        declared: 'VAR Lamp AT %Q0.0 : BOOL; END_VAR',
      }),
    );
    await adapter.start();
    await adapter.forceValue(0x1000, new Uint8Array([0]));
    adapter.setPassthroughMode(true);
    await Bun.sleep(32_000);
    expect((await adapter.listForcedValues()).map((entry) => entry.bytesHex)).toEqual(['00']);
    expect((await adapter.peek(0x1000, 1))[0]).toBe(0);
    await adapter.disconnect();
  }, 50_000);

  it('COM-029 a lost character of the hello is tried again, and the board is used on the framed link', async () => {
    folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
    board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
    const wire = damaged(board.port);
    let hurt = false;
    wire.on.typed = (text) => {
      if (hurt || !text.startsWith('zplc link ')) return text;
      hurt = true;
      return text.replace('zplc link 5', 'zplc link ');
    };
    plugIn(wire.line);
    const adapter = new FramedSerialAdapter();
    adapter.disableAutoPolling = true;
    adapter.linkRequestTimeoutMs = 1200;
    await adapter.connect();
    expect(hurt).toBe(true);
    expect(adapter.framed).toBe(true);
    await adapter.disconnect().catch(() => undefined);
  }, 20_000);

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

    it('Stop interrupts a deploy, sends no part or commit after it, and keeps the program of before', async () => {
      const adapter = await start();
      await adapter.loadProgram(before);
      const link = linkOf(adapter);
      const request = link.request.bind(link);
      let entered = () => {};
      const atBegin = new Promise<void>((done) => (entered = done));
      let release = () => {};
      const held = new Promise<void>((done) => (release = done));
      let stopAt: number | null = null;
      const after: string[] = [];
      link.request = ((name: MessageName, values: never, options?: never) => {
        if (stopAt !== null && (name === 'PROGRAM_CHUNK' || name === 'PROGRAM_COMMIT')) after.push(name);
        const answer = request(name, values, options);
        if (name === 'PROGRAM_BEGIN' && stopAt === null) {
          return answer.then(async (result) => {
            entered();
            await held;
            return result;
          });
        }
        return answer;
      }) as typeof link.request;
      const deploy = adapter.loadProgram(next).then(
        () => 'deployed',
        (error: Error) => error,
      );
      await atBegin;
      stopAt = Date.now();
      const stopping = adapter.stop().catch((error: Error) => error);
      const stopOutcome = await Promise.race([stopping.then((result) => result), Bun.sleep(400).then(() => 'waiting' as const)]);
      release();
      if (stopOutcome === 'waiting') await stopping;
      const outcome = await deploy;
      expect(outcome).toBeInstanceOf(Error);
      expect((outcome as Error).message).toMatch(/Stop interrupted/i);
      expect((outcome as Error).message).toMatch(/keeps the program/i);
      expect(after).toEqual([]);
      expect(await heldProgramOf(adapter, before)).toBe('current');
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

    it('Stop interrupts a deploy by text, sends nothing more, and the board keeps the program of before', async () => {
      const { adapter } = await start();
      const from = board!.typed().length;
      const deploy = adapter.loadProgram(next).then(
        () => 'deployed',
        (error: Error) => error,
      );
      await until('a data part is sent', () => board!.typed().slice(from).includes('zplc data '));
      await adapter.stop();
      const afterStop = board!.typed().length;
      const outcome = await deploy;
      expect(outcome).toBeInstanceOf(Error);
      expect((outcome as Error).message).toMatch(/Stop interrupted/i);
      expect((outcome as Error).message).toMatch(/keeps the program/i);
      expect(board!.typed().slice(afterStop)).not.toContain('zplc data');
      expect(await runs(adapter)).toBe('before');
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

  describe('COM-029 a command by the text link that arrives damaged acts on nothing else', () => {
    // the outputs are never written, so what they show is what the damaged command did
    const program = compiled('N := N + 1; M := M + 1;', {
      declared: 'VAR N : INT {modbus:1}; M : INT {modbus:100}; Lamp AT %Q0.0 : BOOL; END_VAR',
    });
    const start = async () => {
      folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
      board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
      const wire = damaged(board.port);
      plugIn(wire.line);
      const adapter = new SerialAdapter();
      adapter.disableAutoPolling = true;
      await adapter.connect();
      await adapter.loadProgram(program);
      await adapter.start();
      return { adapter, ...wire };
    };
    /** Everything that a damaged command can change. */
    const boardOf = async (adapter: SerialAdapter) => {
      await Bun.sleep(60); // some scans
      const forces = (await adapter.listForcedValues()).map(({ address, bytesHex }) => `${address.toString(16)}=${bytesHex.toLowerCase()}`);
      const [outputs, inputs] = [await adapter.peek(0x1000, 4), await adapter.peek(0, 64)];
      const { bps } = (await (adapter as unknown as { sendJsonCommand: (c: string) => Promise<unknown> }).sendJsonCommand(
        'zplc dbg bp list',
      )) as { bps: number[] };
      const modbus = (await adapter.getCommunicationMap()).map((entry) => entry.effective_value);
      return {
        forces: forces.sort(),
        outputs: Buffer.from(outputs).toString('hex'),
        inputs: Object.fromEntries([...inputs].map((value, at) => [at, value] as const).filter(([, value]) => value !== 0)),
        bps,
        modbus,
      };
    };
    const quiet = { forces: [] as string[], outputs: '00000000', inputs: {}, bps: [] as number[], modbus: [1, 100] };

    interface Case {
      what: string;
      before?: (adapter: SerialAdapter) => Promise<unknown>;
      command: (adapter: SerialAdapter) => Promise<unknown>;
      /** The text that is damaged, and what arrives of it. */
      damage: [string, string];
      from?: Partial<typeof quiet>;
      to: Partial<typeof quiet>;
    }
    const force = (address: number, ...bytes: number[]) => ({
      command: (adapter: SerialAdapter) => adapter.forceValue(address, new Uint8Array(bytes)),
    });
    const poke = { command: (adapter: SerialAdapter) => adapter.pokeN(0x28, new Uint8Array([12])) };
    const bothForced = async (adapter: SerialAdapter) => {
      await adapter.forceValue(0x1000, new Uint8Array([1]));
      await adapter.forceValue(0x100, new Uint8Array([1]));
    };
    const forced = { forces: ['1000=01', '100=01'], outputs: '01000000' };
    const PC = 0x1000; // no line of the program: nothing stops there, and the board keeps it
    const CASES: Case[] = [
      { what: 'force: the address', ...force(0x1000, 1), damage: ['0x1000', '0x100'], to: { forces: ['1000=01'], outputs: '01000000' } },
      {
        what: 'force: a digit of the address changed',
        ...force(0x1000, 1),
        damage: ['0x1000', '0x1001'],
        to: { forces: ['1000=01'], outputs: '01000000' },
      },
      {
        what: 'force: the value',
        ...force(0x1000, 1),
        damage: ['"01"', '"81"'],
        to: { forces: ['1000=01'], outputs: '01000000' },
      },
      {
        what: 'force: the length',
        ...force(0x1000, 1, 255),
        damage: ['"01FF"', '"01"'],
        to: { forces: ['1000=01ff'], outputs: '01ff0000' },
      },
      { what: 'write: the address', ...poke, damage: ['0x28', '0x2'], to: { inputs: { 40: 12 } } },
      { what: 'write: the value', ...poke, damage: ['"12"', '"1"'], to: { inputs: { 40: 12 } } },
      {
        what: 'release: the address',
        before: bothForced,
        command: (adapter) => adapter.clearForcedValue(0x1000),
        damage: ['0x1000', '0x100'],
        from: forced,
        to: { forces: ['100=01'] },
      },
      { what: 'breakpoint: the address', command: (a) => a.setBreakpoint(PC), damage: ['0x1000', '0x100'], to: { bps: [PC] } },
      {
        what: 'breakpoint removed: the address',
        before: async (adapter) => {
          await adapter.setBreakpoint(PC);
          await adapter.setBreakpoint(0x100);
        },
        command: (adapter) => adapter.removeBreakpoint(PC),
        damage: ['0x1000', '0x100'],
        from: { bps: [PC, 0x100] },
        to: { bps: [0x100] },
      },
      { what: 'Modbus: the address', command: (a) => a.setModbusAddress(0, 40), damage: ['"40"', '"4"'], to: { modbus: [40, 100] } },
      { what: 'Modbus: the tag', command: (a) => a.setModbusAddress(1, 40), damage: ['1 "40"', '0 "40"'], to: { modbus: [1, 40] } },
    ];

    for (const { what, before, command, damage, from, to } of CASES)
      it(`${what}, damaged once and then always`, async () => {
        const { adapter, on } = await start();
        const [good, bad] = damage;
        await before?.(adapter);
        const was = { ...quiet, ...from };
        expect(await boardOf(adapter), 'before').toEqual(was);

        let times = 0;
        on.typed = (text) => (text.includes(good) && /force|poke|bp|modbus/.test(text) ? ((times += 1), text.replace(good, bad)) : text);
        const always = await Promise.resolve(command(adapter)).then(
          (done) => (done === false ? 'said' : 'silent'),
          () => 'said',
        );
        on.typed = (text) => text;
        expect(times).toBeGreaterThan(0);
        expect(await boardOf(adapter), 'damaged always').toEqual(was);
        expect(always).toBe('said');

        times = 0;
        on.typed = (text) => (text.includes(good) && (times += 1) === 1 ? text.replace(good, bad) : text);
        expect(await command(adapter)).not.toBe(false);
        on.typed = (text) => text;
        expect(await boardOf(adapter), 'damaged once').toEqual({ ...was, ...{ forces: [], outputs: '00000000', bps: [] }, ...to });
        await adapter.disconnect();
      });

    const lampForced = { ...quiet, forces: ['1000=01'], outputs: '01000000' };
    const forceLamp = (adapter: SerialAdapter) => adapter.forceValue(0x1000, new Uint8Array([1]));

    it('a command whose Enter is lost does not run with the Enter of the next one', async () => {
      const { adapter, on } = await start();
      let lost = 0;
      on.typed = (text) => (text === '\r' && (lost += 1) === 1 ? '' : text);
      await expect(forceLamp(adapter)).rejects.toThrow('confirmation failed');
      expect(await boardOf(adapter)).toEqual(quiet);
      await forceLamp(adapter);
      expect(await boardOf(adapter)).toEqual(lampForced);
      await adapter.disconnect();
    });

    it('Stop: a force abandoned between its text and its Enter on the open link is cleared and never runs', async () => {
      const { adapter, on, release } = await start();
      on.hold = true;
      const from = board!.typed().length;
      const force = forceLamp(adapter).then(
        () => 'done',
        (error: Error) => error.name,
      );
      const end = Date.now() + 2000;
      while (!board!.typed().slice(from).includes('force set') && Date.now() < end) await Bun.sleep(2);
      await Bun.sleep(30);
      const stop = adapter.stop();
      while (!board!.typed().slice(from).includes('zplc stop') && Date.now() < end) await Bun.sleep(2);
      expect(board!.typed().slice(from)).toContain('zplc stop');
      release();
      await stop;
      expect(await force).toBe('StopInterruptedError');
      expect(await boardOf(adapter)).toEqual(quiet);
      on.typed = (text) => text;
      await forceLamp(adapter);
      expect(await boardOf(adapter)).toEqual(lampForced);
      await adapter.disconnect();
    });

    it('a character that arrives as an Enter leaves the quote open, runs nothing and says that nothing changed', async () => {
      const { adapter, on } = await start();
      on.typed = (text) => text.replace(/("1)2/, '$1\r');
      await expect(adapter.poke(0x28, 12)).rejects.toThrow('Nothing was changed');
      on.typed = (text) => text;
      expect(await boardOf(adapter)).toEqual(quiet);
      await expect(adapter.poke(0x28, 12)).resolves.toBeUndefined();
      expect(await boardOf(adapter)).toEqual({ ...quiet, inputs: { 40: 12 } });
      await adapter.disconnect();
    });

    it('with the echo off, and with half a line that somebody left', async () => {
      const { adapter } = await start();
      await adapter.sendRaw('shell echo off\r\n');
      await adapter.sendRaw('zplc dbg force set 0x1001 ');
      await forceLamp(adapter);
      expect(await boardOf(adapter)).toEqual(lampForced);
      await adapter.sendRaw('zplc dbg force clear 0x1000');
      await adapter.setBreakpoint(PC);
      expect(await boardOf(adapter)).toEqual({ ...lampForced, bps: [PC] });
      await adapter.disconnect();
    });

    it('a line of 432 characters, which the shell breaks, and the Terminal used at the same moment', async () => {
      const { adapter } = await start();
      const bytes = new Uint8Array(203).map((_byte, index) => (index === 0 ? 1 : 0));
      const all = [adapter.sendRaw('zplc version\r\n'), adapter.forceValue(0x1000, bytes), adapter.sendRaw('zplc dbg info\r\n')];
      await Promise.all([...all, adapter.setBreakpoint(PC)]);
      expect(await boardOf(adapter)).toEqual({ ...lampForced, forces: [`1000=01${'00'.repeat(202)}`], bps: [PC] });
      await adapter.disconnect();
    });

    it('Stop goes blind and clears a half-typed force when the board sends nothing, with echo on and off', async () => {
      const { adapter, on, release } = await start();
      for (const echoOn of [true, false]) {
        if (!echoOn) {
          await adapter.start();
          await adapter.sendRaw('shell echo off\r\n');
          await Bun.sleep(100);
        }
        await adapter.sendRaw('zplc dbg force set 0x1000 ');
        const from = board!.typed().length;
        on.hold = true;
        const stop = adapter.stop().catch((error: Error) => error);
        const started = Date.now();
        while (!board!.typed().slice(from).includes('zplc stop') && Date.now() - started < 300) await Bun.sleep(5);
        const elapsed = Date.now() - started;
        release();
        const stopOutcome = await Promise.race([stop.then(() => 'stopped'), Bun.sleep(1500).then(() => 'waiting' as const)]);
        if (stopOutcome === 'waiting') {
          const connection = (adapter as unknown as { connection: { isConnected: boolean } }).connection;
          connection.isConnected = false;
          await stop;
        }
        expect(stopOutcome, String(echoOn)).toBe('stopped');
        expect(board!.typed().slice(from)).toContain('zplc stop');
        expect(elapsed, String(echoOn)).toBeLessThan(300);
        expect(await adapter.listForcedValues()).toEqual([]);
      }
      await adapter.disconnect();
    });

    it('a Ctrl+P added at Enter does not recall a different previous force', async () => {
      const { adapter, on } = await start();
      await adapter.forceValue(0x100, new Uint8Array([1]));
      let hurt = false;
      on.typed = (text) => {
        if (!hurt && (text === '\r' || text === '\r\n')) {
          hurt = true;
          return `\x10${text}`;
        }
        return text;
      };
      await adapter.forceValue(0x1000, new Uint8Array([2])).catch(() => undefined);
      on.typed = (text) => text;
      const forces = (await adapter.listForcedValues()).map(({ address, bytesHex }) => `${address.toString(16)}=${bytesHex.toLowerCase()}`);
      expect(forces.sort()).toEqual(['1000=02', '100=01']);
      await adapter.disconnect();
    });

    it('a damaged closing mark does not give its repeated OK to the next plain command', async () => {
      folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
      board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
      const wire = damaged(board.port);
      let hurt = false;
      wire.on.typed = (text) => {
        if (!hurt && text.startsWith('\x15\x15zz') && !text.includes('zplc stop') && text.endsWith('"\r\n')) {
          hurt = true;
          return text.replace(/\r\n$/, '\x10\r\n');
        }
        return text;
      };
      plugIn(wire.line);
      const adapter = new SerialAdapter();
      adapter.disableAutoPolling = true;
      await adapter.connect();
      await adapter.forceValue(0x1000, new Uint8Array([1]));
      wire.on.typed = (text) => text;
      const started = adapter.start().then(
        () => 'resolved',
        (error: Error) => error.message,
      );
      const outcome = await Promise.race([started, Bun.sleep(700).then(() => 'waiting')]);
      expect(outcome).not.toBe('resolved');
      expect(adapter.state).not.toBe('running');
      await adapter.disconnect();
    });

    it('a damaged closing mark on a paced link makes start fail instead of taking the repeated OK', async () => {
      folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
      board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
      const wire = damaged(board.port, { byteMs: 0.08 });
      let hurt = false;
      wire.on.typed = (text) => {
        if (!hurt && text.startsWith('\x15\x15zz') && !text.includes('zplc stop') && text.endsWith('"\r\n')) {
          hurt = true;
          return text.replace(/\r\n$/, '\x10\r\n');
        }
        return text;
      };
      plugIn(wire.line);
      const adapter = new SerialAdapter();
      adapter.disableAutoPolling = true;
      await adapter.connect();
      await adapter.forceValue(0x1000, new Uint8Array(64).fill(1));
      wire.on.typed = (text) => text;
      const error = await adapter.start().then(
        () => null,
        (cause: Error) => cause,
      );
      expect(hurt).toBe(true);
      expect(error).toBeInstanceOf(Error);
      expect(error?.message).toMatch(/Scheduler start failed/);
      expect(adapter.state).not.toBe('running');
      expect((await adapter.getStatus()).state).toBe('idle');
      await adapter.disconnect();
    });

    it('a damaged closing mark on a paced link makes saveRuntimeConfig wait for its own answer', async () => {
      folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
      board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
      const wire = damaged(board.port, { byteMs: 0.08 });
      plugIn(wire.line);
      const adapter = new SerialAdapter();
      adapter.disableAutoPolling = true;
      await adapter.connect();
      await adapter.loadProgram(
        compiled('Lamp := TRUE;', {
          declared: 'VAR N : INT {modbus:1}; M : INT {modbus:100}; Lamp AT %Q0.0 : BOOL; END_VAR',
        }),
      );
      let hurt = false;
      wire.on.typed = (text) => {
        if (!hurt && text.startsWith('\x15\x15zz') && !text.includes('zplc stop') && text.endsWith('"\r\n')) {
          hurt = true;
          return text.replace(/\r\n$/, '\x10\r\n');
        }
        if (text.startsWith('zplc config save')) return text.replace('zplc config save', 'zplc dbg force set zz "01"');
        return text;
      };
      const failure = await adapter.setModbusAddress(0, 40).then(
        () => null,
        (cause: Error) => cause,
      );
      expect(hurt).toBe(true);
      expect(failure).toBeInstanceOf(Error);
      expect(failure?.message).toMatch(/Invalid address/);
      await adapter.disconnect();
    });

    it('Stop and Run keep working on a paced link with the [SCHED] log lines beside their answers', async () => {
      folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
      board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
      const wire = damaged(board.port, { byteMs: 0.08 });
      plugIn(wire.line);
      const adapter = new SerialAdapter();
      adapter.disableAutoPolling = true;
      await adapter.connect();
      await adapter.loadProgram(compiled('N := N + 1;'));
      for (let index = 0; index < 5; index++) {
        await adapter.start();
        await adapter.stop();
      }
      expect(adapter.state).toBe('idle');
      expect((await adapter.getStatus()).state).toBe('idle');
      const output = board.received();
      expect(output.match(/\[SCHED\] Scheduler started with 1 tasks/g)?.length ?? 0).toBeGreaterThanOrEqual(5);
      expect(output.match(/\[SCHED\] Scheduler stopped/g)?.length ?? 0).toBeGreaterThanOrEqual(5);
      const beforeSave = board.received().length;
      await adapter.saveRuntimeConfig();
      const saved = board.received().slice(beforeSave);
      expect(saved).toContain('[HAL] NVS write');
      expect(saved).toContain('OK: Config saved');
      await adapter.disconnect();
    });

    it('Stop by text keeps the faulted state the board reports', async () => {
      folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
      board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
      plugIn(board.port);
      const adapter = new SerialAdapter();
      await adapter.connect();
      await adapter.loadProgram(compiled('N := 1 / N;'));
      await adapter.start();
      await until('the fault is latched', async () => (await adapter.getStatus()).state === 'error');
      await until('ZPLC shows the fault', () => adapter.state === 'error');
      await adapter.stop();
      expect(adapter.state).toBe('error');
      expect((await adapter.getStatus()).state).toBe('error');
      await adapter.disconnect();
    });

    it('control characters and Enter damaged, on the firmware image, act on nothing else', async () => {
      const { adapter, on } = await start();
      const sendChecked = (adapter as unknown as { sendCheckedCommand(command: string): Promise<string> }).sendCheckedCommand.bind(adapter);
      const connection = (adapter as unknown as { connection: Parameters<typeof runChecked>[0] }).connection;
      const commands = [
        { line: 'zplc dbg force set 0x1000 01', answers: ['OK: Forced 1 byte(s) at 0x1000'] },
        {
          line: 'zplc dbg force clear 0x1000',
          answers: ['OK: Cleared force at 0x1000', 'ERROR: Force entry not found at 0x1000'],
        },
        { line: 'zplc dbg poke 0x28 12', answers: ['OK: Wrote 0x0C to 0x0028'] },
        { line: 'zplc dbg bp add 0x1000', answers: ['OK: Breakpoint added at 0x1000', 'ERROR: already exists'] },
      ];
      const controls = [...Array.from({ length: 0x20 }, (_, value) => value), 0x7f];
      type Harm = { kind: 'lost' | 'changed' | 'added'; position: number; value?: number };
      const apply = (text: string, base: number, width: number, harm: Harm): string | null => {
        const at = harm.position - base;
        if (at < 0) return null;
        if (harm.kind === 'added') {
          if (at > width) return null;
          return text.slice(0, at) + String.fromCharCode(harm.value!) + text.slice(at);
        }
        if (at >= width) return null;
        if (harm.kind === 'lost') return text.slice(0, at) + text.slice(at + 1);
        return text.slice(0, at) + String.fromCharCode(harm.value!) + text.slice(at + 1);
      };
      const previousForce = 'zplc dbg force set 0x100 02';
      const damageRun = async (command: string, harm: Harm) => {
        await adapter.sendRaw(`${SPOIL_LINE}${checkedLine(previousForce)}\r${SPOIL_LINE}zz900"\r\n`);
        const write = `${String.fromCharCode(0x15)}${checkedLine(command)}`;
        const head = write.length;
        let applied = false;
        on.typed = (text) => {
          if (applied) return text;
          if (text === write) {
            if (harm.kind === 'added' && harm.position === head) return text;
            const next = apply(text, 0, head, harm);
            if (next !== null) {
              applied = true;
              return next;
            }
          }
          if (text === '\r') {
            const next = apply(text, head, 1, harm);
            if (next !== null) {
              applied = true;
              return next;
            }
          }
          return text;
        };
        try {
          return await runChecked(connection, command, 10_000, { answerTimeoutMs: 300 });
        } finally {
          on.typed = (text) => text;
        }
      };
      const listForces = async () =>
        (await adapter.listForcedValues()).map(({ address, bytesHex }) => `${address.toString(16)}=${bytesHex.toLowerCase()}`);
      const listInputs = async () => {
        const inputs = await adapter.peek(0, 64);
        return Object.fromEntries([...inputs].map((value, at) => [at, value] as const).filter(([, value]) => value !== 0));
      };
      const listBreakpoints = async () =>
        (
          (await (adapter as unknown as { sendJsonCommand(command: string): Promise<unknown> }).sendJsonCommand('zplc dbg bp list')) as {
            bps: number[];
          }
        ).bps;
      const nothingWrongWhenThrew = async (line: string) => {
        if (line === 'zplc dbg force set 0x1000 01') {
          const forces = await listForces();
          expect(forces).toContain('100=02');
          expect(forces.every((entry) => entry === '100=02' || entry === '1000=01')).toBe(true);
        } else if (line === 'zplc dbg force clear 0x1000') {
          const forces = await listForces();
          expect(forces).toContain('100=02');
          expect(forces).toContain('200=01');
          expect(forces.every((entry) => entry === '100=02' || entry === '200=01' || entry === '1000=01')).toBe(true);
        } else if (line === 'zplc dbg poke 0x28 12') {
          const inputs = await listInputs();
          expect(Object.keys(inputs).every((key) => key === '40')).toBe(true);
          if ('40' in inputs) expect([0, 12]).toContain(inputs[40]);
        } else {
          expect((await listBreakpoints()).every((pc) => pc === 0x1000)).toBe(true);
        }
      };
      for (const { line, answers } of commands) {
        await adapter.clearAllForcedValues();
        await adapter.clearBreakpoints();
        if (line === 'zplc dbg force clear 0x1000') {
          await adapter.forceValue(0x1000, new Uint8Array([1]));
          await adapter.forceValue(0x200, new Uint8Array([1]));
        }
        const quoted = checkedLine(line);
        const inner = 1 + quoted.indexOf('"') + 1;
        const head = 1 + quoted.length;
        const harms: Harm[] = [];
        for (const value of controls) {
          harms.push({ kind: 'changed', position: inner, value }, { kind: 'added', position: inner, value });
          harms.push({ kind: 'changed', position: head, value }, { kind: 'added', position: head, value });
        }
        harms.push({ kind: 'lost', position: inner }, { kind: 'lost', position: head });
        for (const harm of harms) {
          const outcome = await damageRun(line, harm).then(
            (answer) => answer,
            (error: Error) => `threw ${error.message}`,
          );
          if (answers.includes(outcome)) continue;
          expect(outcome.startsWith('threw '), `${line} ${JSON.stringify(harm)} -> ${outcome}`).toBe(true);
          await nothingWrongWhenThrew(line);
        }
        on.typed = (text) => text;
        if (line === 'zplc dbg force set 0x1000 01') {
          await sendChecked(line);
          expect((await listForces()).sort()).toEqual(['1000=01', '100=02']);
        } else if (line === 'zplc dbg force clear 0x1000') {
          await sendChecked(line);
          expect((await listForces()).sort()).toEqual(['100=02', '200=01']);
        } else if (line === 'zplc dbg poke 0x28 12') {
          await sendChecked(line);
          expect(await listInputs()).toEqual({ 40: 12 });
        } else {
          await sendChecked('zplc dbg bp add 0x1000');
          const bps = await listBreakpoints();
          expect(bps.every((pc) => pc === 0x1000)).toBe(true);
          expect(bps).toContain(0x1000);
        }
      }
      await adapter.disconnect();
    }, 180_000);
  });

  it('COM-029 Stop goes first on the firmware image, on both links, and meets its limits', async () => {
    const local = async <T>(run: (made: FirmwareBoard) => Promise<T>): Promise<T> => {
      const root = mkdtempSync(join(tmpdir(), 'zplc-stop-session-'));
      const made = await startFirmwareBoard(image, join(root, 'flash.bin'));
      try {
        return await run(made);
      } finally {
        await made.stop();
        rmSync(root, { recursive: true, force: true });
      }
    };
    const textHealthy = await local(async (made) => {
      plugIn(made.port);
      const adapter = new SerialAdapter();
      adapter.disableAutoPolling = true;
      await adapter.connect();
      const pending = Array.from({ length: 20 }, () => adapter.getStatus().catch(() => undefined));
      await Bun.sleep(0);
      const started = Date.now();
      await adapter.stop();
      const elapsed = Date.now() - started;
      await Promise.all(pending);
      await adapter.disconnect();
      return elapsed;
    });
    const textDamaged = await local(async (made) => {
      const wire = damaged(made.port);
      let hurt = false;
      wire.on.typed = (text) => {
        if (!hurt && text.includes('force set')) {
          hurt = true;
          return text.replace('0x1000', '0x1001');
        }
        return text;
      };
      plugIn(wire.line);
      const adapter = new SerialAdapter();
      adapter.disableAutoPolling = true;
      await adapter.connect();
      const active = adapter.forceValue(0x1000, new Uint8Array([1])).then(
        () => 'done',
        (error: Error) => error.message,
      );
      await Bun.sleep(20);
      const started = Date.now();
      await adapter.stop();
      const elapsed = Date.now() - started;
      const outcome = await active;
      await adapter.disconnect();
      return { elapsed, outcome };
    });
    const textStopDamaged = await local(async (made) => {
      const wire = damaged(made.port);
      let hurt = false;
      wire.on.typed = (text) => {
        if (!hurt && text.includes('"stop"')) {
          hurt = true;
          return text.replace('"stop"', '"stxp"');
        }
        return text;
      };
      plugIn(wire.line);
      const adapter = new SerialAdapter();
      adapter.disableAutoPolling = true;
      await adapter.connect();
      const started = Date.now();
      await adapter.stop();
      const elapsed = Date.now() - started;
      await adapter.disconnect();
      return elapsed;
    });
    const framedHealthy = await local(async (made) => {
      plugIn(made.port);
      const adapter = new FramedSerialAdapter();
      adapter.disableAutoPolling = true;
      adapter.linkRequestTimeoutMs = 1200;
      await adapter.connect();
      expect(adapter.framed).toBe(true);
      const pending = Array.from({ length: 20 }, () => adapter.peek(0x2000, 1).catch(() => undefined));
      await Bun.sleep(0);
      const started = Date.now();
      await adapter.stop();
      const elapsed = Date.now() - started;
      await Promise.all(pending);
      await adapter.disconnect();
      return elapsed;
    });
    const framedDamaged = await local(async (made) => {
      const wire = damaged(made.port);
      let arm = false;
      let hurt = false;
      wire.on.typed = (text) => {
        if (arm && !hurt && text.startsWith('zplc link ')) {
          hurt = true;
          return text.slice(0, 14) + (text[14] === '0' ? '1' : '0') + text.slice(15);
        }
        return text;
      };
      plugIn(wire.line);
      const adapter = new FramedSerialAdapter();
      adapter.disableAutoPolling = true;
      adapter.linkRequestTimeoutMs = 1200;
      await adapter.connect();
      expect(adapter.framed).toBe(true);
      arm = true;
      const active = adapter.peek(0x2000, 1).then(
        () => 'done',
        (error: Error) => error.message,
      );
      await Bun.sleep(20);
      const started = Date.now();
      await adapter.stop();
      const elapsed = Date.now() - started;
      const outcome = await active;
      await adapter.disconnect();
      return { elapsed, outcome };
    });
    const framedStopDamaged = await local(async (made) => {
      const wire = damaged(made.port);
      let arm = false;
      let hurt = false;
      wire.on.typed = (text) => {
        if (arm && !hurt && text.startsWith('zplc link ')) {
          hurt = true;
          return text.slice(0, 14) + (text[14] === '0' ? '1' : '0') + text.slice(15);
        }
        return text;
      };
      plugIn(wire.line);
      const adapter = new FramedSerialAdapter();
      adapter.disableAutoPolling = true;
      adapter.linkRequestTimeoutMs = 1200;
      await adapter.connect();
      expect(adapter.framed).toBe(true);
      await adapter.stop(); // opens the session, so the damaged line is the Stop itself
      arm = true;
      const started = Date.now();
      await adapter.stop();
      const elapsed = Date.now() - started;
      await adapter.disconnect();
      return elapsed;
    });
    const framedNoSessionLost = await local(async (made) => {
      const wire = damaged(made.port);
      plugIn(wire.line);
      const adapter = new FramedSerialAdapter();
      adapter.disableAutoPolling = true;
      await adapter.connect();
      expect(adapter.framed).toBe(true);
      const from = made.typed().length;
      wire.on.hold = true;
      const stop = adapter.stop().catch((error: Error) => error);
      const started = Date.now();
      while (!made.typed().slice(from).includes('zplc stop') && Date.now() - started < 300) await Bun.sleep(5);
      const elapsed = Date.now() - started;
      wire.on.hold = false;
      wire.release();
      await stop.catch(() => undefined);
      await adapter.disconnect().catch(() => undefined);
      return elapsed;
    });
    const framedOpenLost = await local(async (made) => {
      const wire = damaged(made.port);
      plugIn(wire.line);
      const adapter = new FramedSerialAdapter();
      adapter.disableAutoPolling = true;
      await adapter.connect();
      expect(adapter.framed).toBe(true);
      await adapter.stop(); // opens the session
      const from = made.typed().length;
      wire.on.hold = true;
      const stop = adapter.stop().catch((error: Error) => error);
      const started = Date.now();
      while (!made.typed().slice(from).includes('zplc link ') && Date.now() - started < 300) await Bun.sleep(5);
      const elapsed = Date.now() - started;
      wire.on.hold = false;
      wire.release();
      await stop;
      await adapter.disconnect();
      return elapsed;
    });
    expect(textHealthy).toBeLessThan(300);
    expect(textDamaged.elapsed).toBeLessThan(1000);
    expect(textDamaged.outcome).not.toContain('Nothing was changed');
    expect(textStopDamaged).toBeLessThan(2000);
    expect(framedHealthy).toBeLessThan(300);
    expect(framedDamaged.elapsed).toBeLessThan(1000);
    expect(framedStopDamaged).toBeLessThan(2000);
    expect(framedOpenLost).toBeLessThan(300);
    expect(framedNoSessionLost).toBeLessThan(300);
  }, 120_000);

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
  it('a second framed Stop during the first sends one STOP frame and ends in under 100 ms', async () => {
    folder = mkdtempSync(join(tmpdir(), 'zplc-firmware-session-'));
    board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
    const wire = damaged(board.port);
    plugIn(wire.line);
    const adapter = new FramedSerialAdapter();
    adapter.disableAutoPolling = true;
    adapter.linkRequestTimeoutMs = 1200;
    await adapter.connect();
    expect(adapter.framed).toBe(true);
    await adapter.stop();
    const link = (adapter as unknown as { link: DeviceLink }).link;
    // With no session, Stop also goes by the text line, and that answer can come before any STOP frame is sent.
    await (adapter as unknown as { ensureSession(link: DeviceLink): Promise<void> }).ensureSession(link);
    const request = link.request.bind(link);
    let secondStartedAt = 0;
    let afterSecond = 0;
    let second: Promise<string> | null = null;
    let armed = false;
    link.request = ((name: MessageName, values: never, options?: never) => {
      if (name !== 'STOP') return request(name, values, options);
      if (secondStartedAt !== 0) afterSecond += 1;
      const answer = request(name, values, options);
      if (!armed) {
        armed = true;
        void answer.then(
          () => {
            if (secondStartedAt !== 0) return;
            wire.on.hold = true;
            setTimeout(() => {
              wire.on.hold = false;
              wire.release();
            }, 30);
            secondStartedAt = Date.now();
            second = adapter.stop().then(
              () => 'ok',
              (error: Error) => error.message,
            );
          },
          () => undefined,
        );
      }
      return answer;
    }) as typeof link.request;
    const first = adapter.stop().then(
      () => 'ok',
      (error: Error) => error.message,
    );
    const end = Date.now() + 3000;
    while (second === null && Date.now() < end) await Bun.sleep(1);
    expect(second).not.toBeNull();
    const outcome = await second!;
    const elapsed = Date.now() - secondStartedAt;
    expect(outcome).toBe('ok');
    expect(afterSecond).toBe(1);
    expect(elapsed).toBeLessThan(100);
    expect(await first).toMatch(/interrupted/i);
    await adapter.disconnect();
  });

  it('300 random damaged lines with a fixed seed run the same on the double and on the firmware image', async () => {
    let seed = 0x1234abcd;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const base = 'zplc dbg poke 0x28 "12" ';
    const chars = [...base];
    const damagedLines: string[] = [];
    for (let index = 0; index < 300; index += 1) {
      const operation = Math.floor(random() * 3);
      const at = Math.floor(random() * chars.length);
      const value = String.fromCharCode(Math.floor(random() * 128));
      const copy = [...chars];
      if (operation === 0) copy.splice(at, 1);
      else if (operation === 1) copy.splice(at, 0, value);
      else copy[at] = value;
      damagedLines.push(copy.join(''));
    }
    const number = (text: string): number => {
      if (/^0x[0-9a-f]+$/i.test(text)) return Number.parseInt(text.slice(2), 16);
      if (/^0[0-7]*$/.test(text)) return text === '0' ? 0 : Number.parseInt(text.slice(1), 8);
      if (/^[1-9][0-9]*$/.test(text)) return Number.parseInt(text, 10);
      return Number.NaN;
    };
    const pokeOf = (line: string): string | null => {
      const tokens = line.trim().split(' ');
      if (tokens.length !== 5 || tokens[0] !== 'zplc' || tokens[1] !== 'dbg' || tokens[2] !== 'poke') return null;
      const address = number(tokens[3]!);
      const value = number(tokens[4]!);
      if (!Number.isInteger(address) || address < 0 || address > 0xffff || !Number.isInteger(value) || value < 0 || value > 255)
        return null;
      return `${address.toString(16)}=${value.toString(16)}`;
    };
    // eslint-disable-next-line no-control-regex
    const stripAnsi = (text: string) => text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
    // eslint-disable-next-line no-control-regex
    const promptAtEnd = /zplc:~\$ \x1b\[m\s*$/;
    const hex = (value: number, digits: number) => value.toString(16).toUpperCase().padStart(digits, '0');
    const pokeRegex = /OK: Wrote 0x([0-9a-fA-F]{2}) to 0x([0-9a-fA-F]{4})/g;
    const firmwarePokes = (out: string): string[] =>
      [...stripAnsi(out).matchAll(pokeRegex)].map(
        (match) => `${Number.parseInt(match[2]!, 16).toString(16)}=${Number.parseInt(match[1]!, 16).toString(16)}`,
      );
    let ran: string[] = [];
    let output = '';
    const type = shellLine(
      (text) => {
        output += text;
      },
      (line) => ran.push(line),
    );
    folder = mkdtempSync(join(tmpdir(), 'zplc-random-lines-'));
    board = await startFirmwareBoard(image, join(folder, 'flash.bin'));
    const firmware = board;
    plugIn(firmware.port);
    const adapter = new SerialAdapter();
    adapter.disableAutoPolling = true;
    await adapter.connect();
    for (const [index, line] of damagedLines.entries()) {
      ran = [];
      output = '';
      const input = `\x15\x15${line}\r\x15\x15zzz"\r`;
      type(input);
      const doublePokes = ran.map(pokeOf).filter((entry): entry is string => entry !== null);
      const from = firmware.received().length;
      await adapter.sendRaw(input);
      await until(`prompt of line ${index}`, () => promptAtEnd.test(firmware.received().slice(from)));
      const firmwareOut = firmware.received().slice(from);
      expect(firmwarePokes(firmwareOut), `${index}: ${JSON.stringify(line)}`).toEqual(doublePokes);
      const okLines = stripAnsi(firmwareOut)
        .split(/\r?\n/)
        .map((text) => text.trim())
        .filter((text) => text.startsWith('OK:'));
      const expectedOk = doublePokes.map((entry) => {
        const [address, value] = entry.split('=');
        return `OK: Wrote 0x${hex(Number.parseInt(value!, 16), 2)} to 0x${hex(Number.parseInt(address!, 16), 4)}`;
      });
      expect(okLines, `${index}: ${JSON.stringify(line)}`).toEqual(expectedOk);
      expect(output.length, `${index}`).toBeGreaterThan(0);
    }
    await adapter.disconnect();
  }, 120_000);
});
