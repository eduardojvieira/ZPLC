/**
 * The same questions on the device link to the firmware (firmwareSession.ts, in the CI job that builds it) and to the double of a board
 * (boardDouble.native.test.ts). Both must give the answers of fixtures/firmwareLinkAnswers.json, so for these questions the double says
 * what the firmware says. An answer is the response or the refusal, and the events and the notices of ZPLC that came with it; times and
 * counts of scans are left out.
 *
 *   ZPLC_RECORD=1 ZPLC_FIRMWARE_SIM=<image> bun test --timeout 90000 ./src/test/firmwareSession.ts      records them again
 */
import { compileMultiTaskProject } from '../compiler';
import { FramedSerialAdapter } from '../runtime/framedSerialAdapter';
import type { DeviceLink } from '../runtime/link/deviceLink';
import type { MessageName } from '../runtime/link/protocol.generated';
import { bytesToLowerHex, hexToBytes } from '../runtime/link/shellTransport';
import { plugIn } from './firmwareBoard';

const VOLATILE = /uptime|cycles|session|overruns|version/i;
/** Longer than the 20 ms between two looks of the firmware at its state, and than some scans of 10 ms. */
const EVENTS_MS = 200;

const compiled = (source: string) =>
  compileMultiTaskProject(
    {
      schemaVersion: 2,
      name: 'Questions',
      version: '1.0.0',
      target: { board: 'rpi_pico' },
      tasks: [{ name: 'Main', trigger: 'cyclic', interval_ms: 10, priority: 1, programs: ['Main.st'] }],
    } as never,
    [{ name: 'Main.st', content: source, language: 'ST' }],
  );
const GOOD = 'PROGRAM Main\nVAR\n  N : INT;\n  Lamp AT %Q0.0 : BOOL;\nEND_VAR\nN := N + 1;\nN := N + 2;\nLamp := TRUE;\nEND_PROGRAM\n';
const FAULTY = 'PROGRAM Main\nVAR\n  N : INT;\n  Z : INT;\nEND_VAR\nN := 5 / Z;\nEND_PROGRAM\n';

function said(value: unknown): string {
  if (value === undefined) return 'done';
  return JSON.stringify(value, (key, field: unknown) => {
    if (VOLATILE.test(key)) return undefined;
    return field instanceof Uint8Array ? `hex:${bytesToLowerHex(field)}` : field;
  });
}

/** The programs of the questions; they are recorded with the answers, so that a change of the compiler changes no answer. */
export interface LinkPrograms {
  good: string;
  faulty: string;
  /** An address between two statements of `good`. */
  breakpoint: number;
}

export function linkPrograms(): LinkPrograms {
  const good = compiled(GOOD);
  const lines = [...new Set(Object.values(good.debugMap!.pou)[0]!.sourceMap.map((entry) => entry.pc))].sort((a, b) => a - b);
  return { good: bytesToLowerHex(good.zplcFile), faulty: bytesToLowerHex(compiled(FAULTY).zplcFile), breakpoint: lines[1]! };
}

export async function askLinkQuestions(port: SerialPort, programs: LinkPrograms): Promise<Record<string, string>> {
  plugIn(port);
  const good = hexToBytes(programs.good);
  const faulty = hexToBytes(programs.faulty);
  const adapter = new FramedSerialAdapter();
  adapter.disableAutoPolling = true;
  adapter.linkRequestTimeoutMs = 10_000;
  let events: string[] = [];
  adapter.setEventHandlers({
    onBreakpointHit: () => events.push('told breakpoint'),
    onStepComplete: (pc) => events.push(`told step ${pc}`),
  });
  await adapter.connect();
  const internals = adapter as unknown as { link: DeviceLink; changing<R>(run: (link: DeviceLink) => Promise<R>): Promise<R> };
  internals.link.onEvent((event) => {
    events.push(event.name === 'EVT_STATUS' ? `EVT_STATUS ${(event.values as { state: number }).state}` : event.name);
  });
  const answers: Record<string, string> = {};
  /** Of the states that were pushed only the last is told: whether a shorter one before it was seen depends on when the board looked. */
  const ask = async (name: string, run: () => Promise<unknown>, tellState = true) => {
    events = [];
    const answer = await run().then(said, (error: Error & { errorName?: string }) => `REFUSED ${error.errorName ?? error.message}`);
    await Bun.sleep(EVENTS_MS);
    const isState = (event: string) => event.startsWith('EVT_STATUS');
    const last = tellState ? events.filter(isState).at(-1) : undefined;
    const others = [...new Set(events.filter((event) => !isState(event)))].sort();
    answers[name] = [answer, ...(last ? [last] : []), ...others].join(' | ');
  };
  const raw = (type: MessageName, values: object = {}) => internals.changing((link) => link.request(type, values as never));
  const one = new Uint8Array([1]);

  await ask('hello', async () => internals.link.info);
  await ask('identity', () => raw('IDENTITY'));
  await ask('status, blank', () => raw('STATUS'));
  await ask('run with no program', () => raw('RUN'));
  await ask('pause with no program', () => raw('PAUSE'));
  await ask('resume with no program', () => raw('RESUME'));
  await ask('step with no program', () => raw('STEP'));
  await ask('reset with no program', () => raw('RESET'));
  await ask('stop when stopped', () => raw('STOP'));
  await ask('breakpoint with no program', () => raw('BP_ADD', { pc: 2 }));
  await ask('remove a breakpoint with no program', () => raw('BP_REMOVE', { pc: 2 }));
  await ask('deploy', () => adapter.loadProgram(good));
  await ask('status, loaded', () => raw('STATUS'));
  await ask('program info', () => raw('PROGRAM_INFO'));
  await ask('step when stopped', () => raw('STEP'));
  await ask('resume when stopped', () => raw('RESUME'));
  await ask('run', () => raw('RUN'));
  await ask('run when running', () => raw('RUN'));
  await ask('step when running', () => raw('STEP'));
  await ask('deploy when running', () => raw('PROGRAM_BEGIN', { size: 100, crc32: 1 }));
  await ask('read past the regions', () => raw('MEM_READ', { address: 0x5000, length: 4 }));
  await ask('read across two regions', () => raw('MEM_READ', { address: 0x1ffe, length: 4 }));
  await ask('write the outputs', () => raw('MEM_WRITE', { address: 0x1000, data: one }));
  await ask('write the inputs', () => raw('MEM_WRITE', { address: 0x0, data: one }));
  await ask('force', () => raw('FORCE_SET', { address: 0x2000, data: new Uint8Array([1, 2]) }));
  await ask('force on part of it', () => raw('FORCE_SET', { address: 0x2001, data: one }));
  await ask('force the same with another length', () => raw('FORCE_SET', { address: 0x2000, data: one }));
  for (let index = 0; index < 8; index += 1) {
    await ask(`force number ${index + 2}`, () => raw('FORCE_SET', { address: 0x2010 + 2 * index, data: one }));
  }
  await ask('forces', () => raw('FORCE_LIST'));
  await ask('release what is not forced', () => raw('FORCE_CLEAR', { address: 0x3000 }));
  await ask('release all', () => raw('FORCE_CLEAR_ALL'));
  await ask('pause', () => raw('PAUSE'));
  await ask('resume after a pause', () => adapter.resume());
  await ask('a breakpoint is hit', () => raw('BP_ADD', { pc: programs.breakpoint }));
  await ask('status at the breakpoint', () => raw('STATUS'));
  await ask('resume, and it is hit again', () => adapter.resume(), false); // paused as before, which may or may not be a change to it
  await ask('state shown after it', async () => adapter.state);
  await ask('step from it', () => raw('STEP'));
  await ask('status after the step', () => raw('STATUS'));
  await ask('step into it', () => adapter.step());
  await ask('breakpoints', () => raw('BP_LIST'));
  await ask('a breakpoint out of the program', () => raw('BP_ADD', { pc: 0x9999 }));
  await ask('no breakpoints', () => raw('BP_CLEAR'));
  await ask('resume', () => raw('RESUME'));
  await ask('stop', () => raw('STOP'));
  const broken = good.slice();
  broken.fill(0xff, broken.length - 12);
  await ask('deploy a broken program', () => adapter.loadProgram(broken));
  await ask('status after it', () => raw('STATUS'));
  await ask('run what it kept', () => raw('RUN'));
  await ask('stop it', () => raw('STOP'));
  await ask('deploy a program that faults', () => adapter.loadProgram(faulty));
  await ask('run it', () => raw('RUN'));
  await ask('status, faulted', () => raw('STATUS'));
  await ask('run when faulted', () => raw('RUN'));
  await ask('step when faulted', () => raw('STEP'));
  await ask('stop when faulted', () => raw('STOP'));
  await ask('status after that stop', () => raw('STATUS'));
  await ask('deploy a broken program when faulted', () => adapter.loadProgram(broken));
  await ask('status after that', () => raw('STATUS'));
  await ask('deploy when faulted', () => adapter.loadProgram(good));
  await ask('status after that deploy', () => raw('STATUS'));
  await adapter.disconnect().catch(() => undefined);
  return answers;
}
