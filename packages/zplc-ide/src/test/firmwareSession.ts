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
import { SerialAdapter } from '../runtime/serialAdapter';
import { plugIn, startFirmwareBoard, type FirmwareBoard } from './firmwareBoard';
import { heldProgramOf } from '../components/heldProgram';
import { askLinkQuestions, linkPrograms, type LinkPrograms } from './linkQuestions';
import { asOldCompiler, pairsBesideTheCode, twinPrograms } from './twinPrograms';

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
      expect(await heldProgramOf(adapter, current, true), name).toBe('other');
      await adapter.loadProgram(asOldCompiler(current)); // the same program, in the file that 2.0.x made of it
      expect(await heldProgramOf(adapter, current, true), `${name}, by 2.0.x`).toBe('other');
      await adapter.loadProgram(current);
      expect(await heldProgramOf(adapter, current, true), name).toBe('current');
    }
    await adapter.disconnect();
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
      expect(await adapter.heldProgram(true)).toEqual(same);
      const damaged = built.zplcFile.slice();
      damaged[damaged.length - 1]! ^= 0xff;
      await expect(adapter.loadProgram(damaged)).rejects.toThrow();
      expect(await adapter.heldProgram(true)).toBeNull(); // the refusal wiped what the checksum is of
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
      expect(await adapter.heldProgram(false)).toEqual(same); // after a power cycle too
      await adapter.start();
      await until('it goes on from what it kept', async () => Number((await values(adapter, 'Kept'))[0]) > Number(kept));

      if (link === 'framed') {
        // the cable goes out after the last part of another program and before it is stored: the board never took that program
        await adapter.stop();
        const { changing } = adapter as unknown as { changing: (run: (link: DeviceLink) => Promise<unknown>) => Promise<unknown> };
        const send = changing.bind(adapter);
        const { chunk_max: part } = (await send((l) => l.request('PROGRAM_BEGIN', { size: damaged.length, crc32: crc32(damaged) }))) as {
          chunk_max: number;
        };
        for (let offset = 0; offset < damaged.length; offset += part)
          await send((l) => l.request('PROGRAM_CHUNK', { offset, data: damaged.subarray(offset, offset + part) }));
        board.unplug();
        await until('ZPLC sees the cable out', () => !adapter.connected);
        adapter = await plug();
        expect(await adapter.heldProgram(true)).toBeNull();
      }
      await adapter.disconnect();
    });
  }
});
