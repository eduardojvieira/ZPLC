// R4-08: a program that faults is said to have faulted, with its cause and its line, and Load and Run get it out of the fault without a
// Reset that nobody mentions. The same cases over the real native runtime and over the WebAssembly runtime of the browser.
import { describe, expect, it } from 'bun:test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { NativeSimulationSupervisor } from '../../shared/nativeSimulationSupervisor';
import { parseLocatedFault } from '../../shared/programFault';
import { itNative, nativeRuntimeBinary } from '../cli/nativeRuntimeGuard';
import { cleanUp } from '../test/cleanUp';
import { builtWasmModule, itWasm } from '../cli/wasmModuleGuard';
import { compileSingleFileWithTask } from '../compiler';
import { translatorFor } from '../i18n';
import type { VMInfo, VMState } from './debugAdapter';
import { NativeAdapter } from './nativeAdapter';
import { faultText, locateFault, ProgramFaultError, vmInfoOf } from './programFault';
import { createWasmSimulationApi } from './wasmRuntime';

const build = (source: string) => compileSingleFileWithTask(source, 'ST', { sourceRef: 'src/main.st', programName: 'Main' });
const WORK = 0x2000;

const GOOD = 'PROGRAM Main\nVAR X : INT; END_VAR\nX := X + 1;\nEND_PROGRAM';
const FAULTS = [
  {
    cause: 'divisionByZero',
    line: 6,
    source: 'PROGRAM Main\nVAR X : INT; Z : INT; END_VAR\nX := X + 1;\nIF X = 20 THEN\n  X := X;\n  X := X / Z;\nEND_IF;\nEND_PROGRAM',
    words: 'division by zero (Main, line 6)',
  },
  {
    cause: 'outOfRange',
    line: 4,
    source: 'PROGRAM Main\nVAR X : INT; T : ARRAY[0..3] OF INT; END_VAR\nX := X + 1;\nT[X] := 1;\nEND_PROGRAM',
    words: 'an index or an address out of range (Main, line 4)',
  },
  {
    cause: 'endless',
    source: 'PROGRAM Main\nVAR X : INT; END_VAR\nWHILE TRUE DO\n  X := 7;\nEND_WHILE;\nEND_PROGRAM',
    words: /^too many steps in one scan, as in an endless loop \(Main, line [34]\)$/,
  },
] as const;

async function nativeAdapter(): Promise<{ adapter: NativeAdapter; close: () => Promise<void> }> {
  const persistRoot = await mkdtemp(join(tmpdir(), 'zplc-fault-'));
  const supervisor = new NativeSimulationSupervisor({
    clientName: 'zplc-fault-test',
    clientVersion: '0',
    environment: { ...process.env, ZPLC_NATIVE_SIM_BIN: nativeRuntimeBinary, ZPLC_PERSIST_ROOT: persistRoot },
  });
  const adapter = new NativeAdapter({
    startSession: () => supervisor.startSession(),
    stopSession: () => supervisor.stopSession(),
    request: (request: never) => supervisor.request(request),
    onEvent: (callback: never) => supervisor.onEvent(callback),
  } as never);
  return {
    adapter,
    close: async () => {
      await adapter.disconnect().catch(() => undefined);
      await cleanUp(() => supervisor.stopSession().catch(() => undefined), persistRoot);
    },
  };
}

async function wasmAdapter(): Promise<{ adapter: NativeAdapter; close: () => Promise<void> }> {
  const adapter = new NativeAdapter(createWasmSimulationApi({ loadModule: async () => builtWasmModule().bytes }));
  return { adapter, close: () => adapter.disconnect() };
}

const until = async (holds: () => boolean) => {
  const deadline = Date.now() + 5_000;
  while (!holds() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
};

for (const [name, itRuntime, open] of [
  ['native', itNative, nativeAdapter],
  ['browser', itWasm, wasmAdapter],
] as const) {
  describe(`a program that faults in the ${name} runtime`, () => {
    for (const fault of FAULTS) {
      itRuntime(
        `${fault.cause}: the state, the cause and the line are told, and a corrected program loads and runs`,
        async () => {
          const { adapter, close } = await open();
          let state: VMState = 'idle';
          let info: VMInfo | undefined;
          adapter.setEventHandlers({ onStateChange: (next) => (state = next), onInfoUpdate: (next) => (info = next) });
          try {
            await adapter.connect();
            const bad = build(fault.source);
            await adapter.loadProgram(bad.zplcFile);
            await adapter.start();
            await until(() => state === 'error');
            expect(adapter.state).toBe('error');
            const located = locateFault(info!, bad.debugMap);
            expect(located.cause).toBe(fault.cause);
            if ('line' in fault) expect(located.line).toBe(fault.line);
            const words = faultText(located, translatorFor('en').t);
            if (typeof fault.words === 'string') expect(words).toBe(fault.words);
            else expect(words).toMatch(fault.words);
            // the values of the last scan can still be read
            expect((await adapter.peek(WORK, 2))[0]).toBeGreaterThan(0);

            // Stop does not hide the fault, and a corrected program runs with no Reset
            await adapter.stop();
            expect(adapter.state).toBe('error');
            await adapter.loadProgram(build(GOOD).zplcFile);
            expect(adapter.state).toBe('idle');
            await adapter.start();
            await until(() => info?.fault === undefined && (info?.cycles ?? 0) > 2);
            expect(adapter.state).toBe('running');
            expect(info?.fault).toBeUndefined();
          } finally {
            await close();
          }
        },
        60_000,
      );
    }

    itRuntime(
      'Run, Step and the clock of a plant leave the fault too, and the breakpoints stay',
      async () => {
        const { adapter, close } = await open();
        try {
          await adapter.connect();
          const bad = build(FAULTS[0].source);
          await adapter.loadProgram(bad.zplcFile);
          const pc = bad.debugMap.pou.Main!.breakpoints.find((entry) => entry.line === 5)!.pc;
          const faultNow = async () => {
            await until(() => adapter.state === 'error' || adapter.state === 'paused');
            if (adapter.state === 'paused') await adapter.resume();
            await until(() => adapter.state === 'error');
            expect(adapter.state).toBe('error');
          };
          await adapter.start();
          await faultNow();
          await adapter.setBreakpoint(pc);
          await adapter.start();
          expect(await adapter.getBreakpoints()).toEqual([pc]);
          await faultNow();
          await adapter.step();
          expect(adapter.state).toBe('paused');
          await adapter.clearBreakpoints();
          await adapter.resume();
          await faultNow();

          // a plant: the runtime refuses the scan, and the refusal says which fault it was
          const { scanIntervalMs } = await adapter.setClockMode('virtual');
          let thrown: unknown;
          for (let scan = 0; scan < 30 && thrown === undefined; scan += 1)
            await adapter.scenarioStep(scan * scanIntervalMs).catch((error: unknown) => (thrown = error));
          expect(thrown).toBeInstanceOf(ProgramFaultError);
          expect(locateFault((thrown as ProgramFaultError).info, bad.debugMap)).toMatchObject({ cause: 'divisionByZero', line: 6 });
          expect(adapter.state).toBe('error');
        } finally {
          await close();
        }
      },
      60_000,
    );
  });
}

describe('the words of a fault', () => {
  const { t } = translatorFor('es');
  it('are in the language of the interface, and a diagram gives its unit without a line of generated text', () => {
    const { debugMap } = build(FAULTS[0].source);
    const main = debugMap.pou.Main!;
    const pc = main.sourceMap.find((entry) => entry.line === 6)!.pc;
    expect(faultText(locateFault({ pc, error: 3, fault: 'vm_fault' }, debugMap), t)).toBe('división por cero (Main, línea 6)');
    const ladder = { ...debugMap, pou: { Main: { ...main, sourceRef: 'src/main.ld.json' } } };
    expect(faultText(locateFault({ pc, error: 3, fault: 'vm_fault' }, ladder), t)).toBe('división por cero (Main)');
    expect(locateFault({ pc, error: 0, fault: 'deadline_miss' }, debugMap)).toEqual({ cause: 'deadline', code: 0 });
    expect(faultText(locateFault({ pc: 0xffff, error: 7, fault: 'vm_fault' }, debugMap), t)).toContain('7');
  });

  it('a unit that no window can show is left out where the fault is made, so the notice and the rail say the same', () => {
    const { debugMap } = build(FAULTS[0].source);
    const main = debugMap.pou.Main!;
    const pc = main.sourceMap.find((entry) => entry.line === 6)!.pc;
    const unitOf = (name: string) => locateFault({ pc, error: 3, fault: 'vm_fault' }, { ...debugMap, pou: { [name]: main } }).unit;
    expect(unitOf('Pump & valve.st')).toBe('Pump & valve.st');
    for (const name of ['a<b>.st', 'a\nb.st', 'x'.repeat(129)]) expect(unitOf(name)).toBeUndefined();
  });

  it('the information of a faulted program is that of the task that failed, not of the one in focus', () => {
    const task = (task_id: number, error: number, pc: number) => ({ task_id, error, pc, sp: 0, halted: false });
    const snapshot = {
      state: 'error',
      stats: { cycles: 4 },
      fault: { reason: 'vm_fault', task_id: 2 },
      focused_vm: { pc: 1, sp: 0, halted: false, error: 0 },
      tasks: [task(1, 0, 1), task(2, 3, 42), task(3, 0, 7)],
    };
    expect(vmInfoOf(snapshot as never)).toMatchObject({ pc: 42, error: 3, fault: 'vm_fault' });
    // no task has an error of its own: the runtime names the one that failed
    const named = { ...snapshot, tasks: [task(1, 0, 1), task(2, 0, 42)] };
    expect(vmInfoOf(named as never)).toMatchObject({ pc: 42 });
  });

  it('a fault from another process is taken only in its exact shape', () => {
    expect(parseLocatedFault({ cause: 'endless', code: 8, unit: 'Main', line: 3 })).toEqual({
      cause: 'endless',
      code: 8,
      unit: 'Main',
      line: 3,
    });
    // a file with several blocks gives its own name to the unit, and a person names files freely
    for (const unit of ['my-divider', 'División', 'my divider', 'Válvula (2)'])
      expect(parseLocatedFault({ cause: 'endless', code: 8, unit, line: 3 })?.unit).toBe(unit);
    for (const value of [
      null,
      {},
      { cause: 'x', code: 1 },
      { cause: 'endless', code: 8, unit: '/home/me' },
      { cause: 'endless', code: 8, unit: 'C:\\\\Users' },
      { cause: 'endless', code: 8, unit: 'a\\nb' },
      { cause: 'endless', code: 8, unit: '' },
      { cause: 'endless', code: 8, line: 0 },
    ])
      expect(parseLocatedFault(value)).toBeUndefined();
  });
});
