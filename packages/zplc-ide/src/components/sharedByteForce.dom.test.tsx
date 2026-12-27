// Forcing one BOOL of a byte from the Watch table, over the runtimes themselves: the native one, the WebAssembly one, and the native one
// behind the rules of a board (serial). What the program reads is asked to the runtime, not to the table.
import { afterEach, describe, expect } from 'bun:test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { useEffect } from 'react';

import { NativeSimulationSupervisor } from '../../shared/nativeSimulationSupervisor';
import { itNative, nativeRuntimeBinary } from '../cli/nativeRuntimeGuard';
import { builtWasmModule, itWasm } from '../cli/wasmModuleGuard';
import type { IDebugAdapter } from '../runtime/debugAdapter';
import { createWasmSimulationApi } from '../runtime/wasmRuntime';
import { cleanUp } from '../test/cleanUp';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { compileSingleFileWithTask } = await import('../compiler');
const { NativeAdapter } = await import('../runtime/nativeAdapter');
const { describePolledDebugVariable } = await import('../hooks/debugPollingPaths');
const { useIDEStore } = await import('../store/useIDEStore');
const { useNotifications } = await import('../store/notifications');
const { useDebugControllerForces } = await import('../hooks/useDebugControllerForces');
const { useBoardProgram } = await import('../store/boardProgram');
const { answerConfirmation, currentConfirmation, mountConfirmHost } = await import('../store/actionConfirm');
const { DebugWatchPanel } = await import('./DebugWatchPanel');

const SOURCE = `PROGRAM Main
VAR_INPUT B0 AT %I0.0 : BOOL; B3 AT %I0.3 : BOOL; B7 AT %I0.7 : BOOL; Alone AT %I1.5 : BOOL; END_VAR
VAR_OUTPUT Q0 AT %Q0.0 : BOOL; Q3 AT %Q0.3 : BOOL; Q7 AT %Q0.7 : BOOL; END_VAR
VAR S0 : BOOL; S3 : BOOL; S7 : BOOL; SAlone : BOOL; Flag : BOOL; Next : BOOL; SFlag : BOOL; END_VAR
S0 := B0; S3 := B3; S7 := B7; SAlone := Alone;
Q0 := FALSE; Q3 := TRUE; Q7 := FALSE;
SFlag := Flag;
Flag := FALSE; Next := FALSE;
END_PROGRAM`;
const built = compileSingleFileWithTask(SOURCE, 'ST', { sourceRef: 'src/main.st', programName: 'Main' });
const WATCHED = ['B0', 'B3', 'B7', 'Alone', 'Q0', 'Q3', 'Q7', 'Flag', 'Next'];
const SEEN = ['S0', 'S3', 'S7', 'SAlone', 'SFlag'];

type Api = ReturnType<typeof useDebugControllerForces>;
let api!: Api;
let adapter!: IDebugAdapter;
const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function Bench({ epoch }: { epoch: number }) {
  const debugMap = useIDEStore((state) => state.debug.debugMap);
  const forces = useDebugControllerForces({
    adapter,
    adapterRef: { current: adapter },
    vmState: 'running',
    forcesUnconfirmed: false,
    watchVariables: WATCHED,
    debugMap,
    forcesEpoch: epoch,
  });
  useEffect(() => {
    api = forces;
  });
  return <DebugWatchPanel {...forces} hasActiveSerialSession={adapter.type === 'serial'} />;
}

const read = async (names: string[]) => {
  const rows = await adapter.readWatchVariables(names.map((name) => describePolledDebugVariable(built.debugMap, name)!));
  return new Map(rows.map(({ name, value }) => [name, value as boolean]));
};
/** What the program read in a later scan, and the live values of the table. */
const settle = async () => {
  await dom.act(() => new Promise((resolve) => setTimeout(resolve, 120)));
  const values = await read([...WATCHED, ...SEEN]);
  dom.act(() => useIDEStore.setState((state) => ({ debug: { ...state.debug, liveValues: values as never } })));
  return (names: string[]) => names.filter((name) => values.get(name));
};
const box = (name: string) =>
  dom.screen.getByRole<HTMLInputElement>('checkbox', { name: dom.t('workbench.watch.forcePath', { path: name }) });
const held = () => WATCHED.filter((name) => dom.screen.getByRole('cell', { name }).closest('tr')!.querySelector('[data-held]') !== null);
const forceNotices = () => useNotifications.getState().items.filter(({ kind }) => kind === 'force');
const forced = () => WATCHED.filter((name) => box(name).checked);
const bytes = async () => (await adapter.listForcedValues()).map((entry) => [entry.address, entry.bytesHex.toUpperCase()]);

async function open(make: () => Promise<IDebugAdapter>) {
  adapter = await make();
  cleanups.push(() => adapter.disconnect().catch(() => undefined));
  const deploy = adapter.type === 'serial' ? useBoardProgram.getState().beginDeploy(adapter) : null;
  await adapter.loadProgram(built.zplcFile);
  if (deploy) useBoardProgram.getState().finishDeploy(deploy, adapter, built.debugMap);
  await adapter.start();
  dom.patchStore(useIDEStore, {
    debug: {
      ...useIDEStore.getState().debug,
      mode: adapter.type === 'serial' ? 'hardware' : 'simulation',
      debugMap: built.debugMap,
      watchVariables: WATCHED,
      liveValues: new Map(),
      forcedValues: new Map(),
      forcesUnconfirmed: false,
    },
  } as never);
  cleanups.push(mountConfirmHost());
  const view = dom.render(<Bench epoch={0} />);
  await settle();
  return {
    ...view,
    /** Reads the list of the runtime again, as after a new connection. */
    list: async (epoch: number) => {
      view.rerender(<Bench epoch={epoch} />);
      await settle();
    },
    /** Clicks the Force box of a row and answers the question, if there is one; returns what it said. */
    toggle: async (name: string, answer = true) => {
      await view.user.click(box(name));
      await dom.act(() => new Promise((resolve) => setTimeout(resolve, 20)));
      const said = currentConfirmation()?.description ?? null;
      if (said !== null) await dom.act(async () => answerConfirmation(answer));
      await settle();
      return said;
    },
  };
}

async function native(): Promise<IDebugAdapter> {
  const root = await mkdtemp(join(tmpdir(), 'zplc-shared-byte-'));
  const supervisor = new NativeSimulationSupervisor({
    clientName: 'zplc-shared-byte-test',
    clientVersion: '0',
    environment: { ...process.env, ZPLC_NATIVE_SIM_BIN: nativeRuntimeBinary, ZPLC_PERSIST_ROOT: root },
  });
  const made = new NativeAdapter(supervisor);
  cleanups.push(async () => {
    await made.disconnect().catch(() => undefined);
    await cleanUp(() => supervisor.stopSession().catch(() => undefined), root);
  });
  await made.connect();
  return made;
}

/** The native runtime behind the rules of a board: a force asks first, and the list of the runtime fills the table. */
async function board(): Promise<IDebugAdapter> {
  const made = await native();
  Object.defineProperty(made, 'type', { value: 'serial' });
  return made;
}

async function wasm(): Promise<IDebugAdapter> {
  const made = new NativeAdapter(
    createWasmSimulationApi({
      loadModule: async () => builtWasmModule().bytes,
      clock: () => performance.now(),
      schedule: (callback) => setTimeout(callback, 5),
      cancel: (id) => clearTimeout(id as never),
      retainStorage: 'memory',
    }),
  );
  await made.connect();
  return made;
}

const RUNTIMES = [
  ['the native simulation', native, itNative],
  ['the WebAssembly simulation', wasm, itWasm],
  ['a board (the native runtime behind a serial adapter)', board, itNative],
] as const;

for (const [runtime, make, itHere] of RUNTIMES) {
  describe(`A force on one BOOL of a byte, on ${runtime} (IDE-019)`, () => {
    itHere(
      'changes only its bit, for the bits 0, 3 and 7 of the inputs, and its release gives the input back',
      async () => {
        const { toggle } = await open(make);
        for (const bit of [0, 3, 7]) {
          await toggle(`B${bit}`);
          expect(forced()).toEqual([`B${bit}`]);
          await dom.act(() => api.toggleForceValue(`B${bit}`, 0, true, 'BOOL', true, undefined, bit));
          expect((await settle())(['S0', 'S3', 'S7'])).toEqual([`S${bit}`]);
          expect(await bytes()).toEqual([[0, (1 << bit).toString(16).padStart(2, '0').toUpperCase()]]);
          await toggle(`B${bit}`);
          expect((await settle())(['S0', 'S3', 'S7'])).toEqual([]);
          expect(await bytes()).toEqual([]);
          expect([...forced(), ...held()]).toEqual([]);
        }
      },
      30_000,
    );

    itHere(
      'changes only its bit, for the bits 0, 3 and 7 of the outputs, whatever the program writes to them',
      async () => {
        const { toggle } = await open(make);
        // the program holds Q3 on and the others off
        for (const [bit, on, expected] of [
          [0, true, ['Q0', 'Q3']],
          [3, false, []],
          [7, true, ['Q3', 'Q7']],
        ] as const) {
          await toggle(`Q${bit}`);
          await dom.act(() => api.toggleForceValue(`Q${bit}`, 0x1000, on, 'BOOL', true, undefined, bit));
          expect((await settle())(['Q0', 'Q3', 'Q7'])).toEqual([...expected]);
          await toggle(`Q${bit}`);
          expect((await settle())(['Q0', 'Q3', 'Q7'])).toEqual(['Q3']);
        }
      },
      30_000,
    );

    itHere(
      'keeps the first force when a second one is given in the byte, and the other when one is released',
      async () => {
        const { toggle, list, user } = await open(make);
        await toggle('B0');
        await dom.act(() => api.toggleForceValue('B0', 0, true, 'BOOL', true, undefined, 0));
        await settle();
        expect([forced(), held()]).toEqual([['B0'], ['B3', 'B7']]);

        await toggle('B3');
        await dom.act(() => api.toggleForceValue('B3', 0, true, 'BOOL', true, undefined, 3));
        await settle();
        expect([forced(), held()]).toEqual([['B0', 'B3'], ['B7']]);
        expect((await settle())(['S0', 'S3', 'S7'])).toEqual(['S0', 'S3']);
        expect(await bytes()).toEqual([[0, '09']]);

        // the list of the runtime has one byte, and the table still knows its two bits
        await list(1);
        expect([forced(), held()]).toEqual([['B0', 'B3'], ['B7']]);

        // the person reads, at the release, that the value stays and whose force keeps it; a board says it before too
        const said = await toggle('B0');
        const stays = dom.t('forceByte.stillHeld', { name: 'B0', names: 'B3' });
        expect(said).toBe(adapter.type === 'serial' ? stays : null);
        expect(forceNotices()).toMatchObject([
          { status: 'warning', title: dom.t('forceByte.releasedTitle', { name: 'B0' }), detail: stays },
        ]);
        expect([forced(), held()]).toEqual([['B3'], ['B0', 'B7']]);
        expect((await settle())(['S0', 'S3', 'S7'])).toEqual(['S0', 'S3']);
        expect(await bytes()).toEqual([[0, '09']]);

        await toggle('Alone');
        expect(forceNotices()).toEqual([]); // it spoke of the change before this one
        await user.click(dom.screen.getByRole('button', { name: dom.t('workbench.watch.releaseAll') }));
        if (currentConfirmation()) await dom.act(async () => answerConfirmation(true));
        await settle();
        expect([forced(), held()]).toEqual([[], []]);
        expect((await settle())(['S0', 'S3', 'S7', 'SAlone'])).toEqual([]);
        expect(await bytes()).toEqual([]);
      },
      30_000,
    );

    itHere(
      'two forces given at once in a byte both arrive',
      async () => {
        await open(make);
        await dom.act(async () => {
          await Promise.all([
            api.toggleForceValue('B0', 0, true, 'BOOL', true, undefined, 0),
            api.toggleForceValue('B7', 0, true, 'BOOL', true, undefined, 7),
          ]);
        });
        expect((await settle())(['S0', 'S3', 'S7'])).toEqual(['S0', 'S7']);
        expect(forced()).toEqual(['B0', 'B7']);
      },
      30_000,
    );

    itHere(
      'a BOOL of the memory has its byte for itself: nothing else is held',
      async () => {
        const { toggle } = await open(make);
        await toggle('Flag');
        await dom.act(() => api.toggleForceValue('Flag', describePolledDebugVariable(built.debugMap, 'Flag')!.address, true, 'BOOL', true));
        expect((await settle())(['SFlag', 'Flag', 'Next'])).toEqual(['SFlag', 'Flag']);
        expect([forced(), held()]).toEqual([['Flag'], []]);
        await toggle('Flag');
        expect((await settle())(['SFlag', 'Flag'])).toEqual([]);
      },
      30_000,
    );

    itHere(
      'names the other variables of the byte that it holds: a board in its question, and both beside the count while the force lasts',
      async () => {
        const { toggle } = await open(make);
        const isBoard = adapter.type === 'serial';
        const alsoHeld = () => document.querySelector('[data-held-too]')?.textContent ?? null;
        const names = (list: string) => dom.t('forceByte.alsoHeldNames', { names: list });
        const said = await toggle('B3', false);
        if (isBoard) {
          expect(said).toContain('B0, B7');
          expect(await bytes()).toEqual([]);
          await toggle('B3');
        } else expect(said).toBeNull();
        expect(forced()).toEqual(['B3']);
        expect(alsoHeld()).toBe(names('B0, B7'));
        // a change of the same force says nothing more
        await dom.act(() => api.toggleForceValue('B3', 0, true, 'BOOL', true, undefined, 3));
        expect(forceNotices()).toEqual([]);
        // the byte is held already: a second force of it holds nothing new
        const second = await toggle('B0');
        if (isBoard) expect(second).not.toContain('B7');
        else expect(second).toBeNull();
        expect(alsoHeld()).toBe(names('B7'));
        await dom.act(() => api.clearAllForcedValues());
        const alone = await toggle('Alone');
        if (isBoard) expect(alone).not.toContain('B0');
        else expect(alone).toBeNull();
        expect(alsoHeld()).toBeNull();
      },
      30_000,
    );
  });
}

describe('A force on one BOOL of a byte that cannot be told or done (IDE-019)', () => {
  itNative('sends nothing when the byte cannot be read, and says so', async () => {
    const { user } = await open(native);
    const peek = adapter.peek.bind(adapter);
    adapter.peek = async () => {
      throw new Error('Command timeout');
    };
    await user.click(box('B3'));
    await dom.waitFor(() => expect(dom.screen.queryByRole('alert')).not.toBeNull());
    adapter.peek = peek;
    expect(await bytes()).toEqual([]);
    expect(forced()).toEqual([]);
    expect(dom.screen.getByRole('alert').textContent).toBe(dom.t('forceByte.unreadable'));
  });

  itNative('a byte that the board holds since before this session is shown as held, not as a force on one of its variables', async () => {
    const { toggle, list } = await open(board);
    await adapter.forceValue(0, Uint8Array.of(0x80));
    await adapter.forceValue(1, Uint8Array.of(0x20));
    await list(1);
    // one declared variable in the byte: it is that one. Several: nobody knows which.
    expect([forced(), held()]).toEqual([['Alone'], ['B0', 'B3', 'B7']]);
    expect(useIDEStore.getState().debug.forcedValues.has('%IB0')).toBe(true);
    // it has no row to release it from, and the panel says what frees it
    const releaseAll = dom.t('workbench.watch.releaseAll');
    expect(document.querySelector('[data-place-force]')!.textContent).toBe(dom.t('forceByte.place', { names: '%IB0', releaseAll }));

    await toggle('B0');
    await dom.act(() => api.toggleForceValue('B0', 0, true, 'BOOL', true, undefined, 0));
    await list(2);
    expect((await settle())(['S0', 'S3', 'S7'])).toEqual(['S0', 'S7']);
    expect([forced(), held()]).toEqual([
      ['B0', 'Alone'],
      ['B3', 'B7'],
    ]);
    // its release leaves the byte as the board had it held: it was not this session that forced it
    await toggle('B0');
    expect(forceNotices()[0]!.detail).toBe(dom.t('forceByte.stillHeldPlace', { name: 'B0', names: '%IB0', releaseAll }));
    expect(await bytes()).toHaveLength(2);
    expect(held()).toEqual(['B0', 'B3', 'B7']);
  });

  itNative('a write that Reset undid does not come back with the write of another bit of the byte', async () => {
    await open(native);
    await dom.act(() => api.setValue(0, true, 'BOOL', undefined, 0));
    for (const again of [
      () => adapter.reset(),
      () => adapter.stop(),
      () => adapter.stop().then(() => adapter.loadProgram(built.zplcFile)),
    ]) {
      await dom.act(again);
      if ((await adapter.peek(0, 1))[0] !== 0) await dom.act(() => adapter.reset()); // Stop alone keeps the inputs
      await dom.act(() => adapter.start());
      await dom.act(() => api.setValue(0, true, 'BOOL', undefined, 3));
      expect((await settle())(['S0', 'S3', 'S7'])).toEqual(['S3']);
    }
  });

  itNative('bits written one after the other while the scans go by all arrive, set and cleared', async () => {
    await open(native);
    for (let round = 0; round < 12; round += 1) {
      const on = round % 2 === 0;
      for (const bit of [0, 3, 7]) {
        await api.setValue(0, on, 'BOOL', undefined, bit);
        await new Promise((resolve) => setTimeout(resolve, round)); // from at once to a scan apart
      }
      await dom.waitFor(async () => expect((await adapter.peek(0, 1))[0]).toBe(on ? 0b1000_1001 : 0));
    }
  });

  for (const [runtime, make, itHere] of RUNTIMES.slice(0, 2)) {
    itHere(
      `several bits written inside one scan, and one more some scans later, all arrive, on ${runtime}`,
      async () => {
        await open(make);
        const slow = compileSingleFileWithTask(SOURCE, 'ST', { sourceRef: 'src/main.st', programName: 'Main', intervalMs: 100 });
        await adapter.stop();
        await adapter.loadProgram(slow.zplcFile);
        await adapter.start();
        const cycles = async () => (await adapter.getInfo()).cycles;
        const scans = async (count: number) => {
          const until = (await cycles()) + count;
          while ((await cycles()) < until) await new Promise((resolve) => setTimeout(resolve, 5));
        };
        for (const together of [3, 4, 5]) {
          for (const later of [1, 2, 3]) {
            await scans(1); // from the start of a scan, so that the writes share it
            for (let bit = 0; bit < together; bit += 1) await api.setValue(0, true, 'BOOL', undefined, bit);
            await scans(later);
            await api.setValue(0, true, 'BOOL', undefined, 6);
            await scans(together + 2); // the runtime takes one write to a byte in each scan
            expect([together, later, (await adapter.peek(0, 1))[0]]).toEqual([together, later, 0b100_0000 | ((1 << together) - 1)]);
            await adapter.setValue(0, Uint8Array.of(0));
            await scans(2);
          }
        }
      },
      60_000,
    );

    /** The program with a scan every 1500 ms, just after one: the next is far. */
    const openSlow = async () => {
      const slow = compileSingleFileWithTask(SOURCE, 'ST', { sourceRef: 'src/main.st', programName: 'Main', intervalMs: 1500 });
      await open(make);
      await adapter.stop();
      await adapter.loadProgram(slow.zplcFile);
      await adapter.start();
      const cycles = async () => (await adapter.getInfo()).cycles;
      await dom.waitFor(async () => expect(await cycles()).toBeGreaterThan(0));
      return cycles;
    };
    /** The byte once every write that waited has had its scan. */
    const settled = async (cycles: () => Promise<number>) => {
      const from = await cycles();
      await dom.waitFor(async () => expect(await cycles()).toBeGreaterThan(from + 2), { timeout: 8_000 });
      return (await adapter.peek(0, 1))[0];
    };

    itHere(
      `a bit whose write goes out just before Pause, or just before Resume, is not lost to the next one, on ${runtime}`,
      async () => {
        const cycles = await openSlow();
        /** Writes a bit and sends the command right behind that write, before its answer. */
        const writeAnd = async (bit: number, command: () => Promise<void>, first = false) => {
          const send = adapter.setValue.bind(adapter);
          let done: Promise<void> | undefined;
          adapter.setValue = async (address, bytes) => {
            if (first) done ??= command();
            const sent = send(address, bytes);
            done ??= command();
            return sent;
          };
          await api.setValue(0, true, 'BOOL', undefined, bit);
          adapter.setValue = send;
          await done;
        };
        await writeAnd(0, () => adapter.pause());
        await api.setValue(0, true, 'BOOL', undefined, 3);
        expect((await adapter.peek(0, 1))[0]).toBe(0b1001);
        await writeAnd(1, () => adapter.resume(), true); // this one meets a program that runs again: it waits
        await api.setValue(0, true, 'BOOL', undefined, 7);
        expect(await settled(cycles)).toBe(0b1000_1011);
      },
      20_000,
    );

    itHere(
      `a whole byte written directly is what the next bit is made from, running and paused, on ${runtime}`,
      async () => {
        const cycles = await openSlow();
        await api.setValue(0, true, 'BOOL', undefined, 0);
        await adapter.pause();
        await api.setValue(0, 0, 'BYTE');
        await api.setValue(0, true, 'BOOL', undefined, 3);
        expect((await adapter.peek(0, 1))[0]).toBe(0b1000); // the runtime dropped what waited
        await adapter.resume();
        expect(await settled(cycles)).toBe(0b1000);
        await api.setValue(0, true, 'BOOL', undefined, 0);
        await api.setValue(0, 0b110_0000, 'BYTE'); // both wait for their scans
        await api.setValue(0, true, 'BOOL', undefined, 3);
        expect(await settled(cycles)).toBe(0b110_1000);
      },
      30_000,
    );

    itHere(
      `bits written before a pause and during it are both there, at once and after the program goes on, on ${runtime}`,
      async () => {
        const cycles = await openSlow();
        await api.setValue(0, true, 'BOOL', undefined, 0);
        await api.setValue(0, true, 'BOOL', undefined, 1);
        await adapter.pause();
        const paused = await cycles();
        expect((await adapter.peek(0, 1))[0]).toBe(0); // what the program has seen so far
        await api.setValue(0, true, 'BOOL', undefined, 3);
        expect((await adapter.peek(0, 1))[0]).toBe(0b1011);
        await api.setValue(0, false, 'BOOL', undefined, 1);
        expect((await adapter.peek(0, 1))[0]).toBe(0b1001);
        expect(await cycles()).toBe(paused); // no scan came between
        await adapter.resume();
        await api.setValue(0, true, 'BOOL', undefined, 7);
        await dom.waitFor(async () => expect(await cycles()).toBeGreaterThan(paused + 2), { timeout: 8_000 });
        expect((await adapter.peek(0, 1))[0]).toBe(0b1000_1001);
        expect((await settle())(['S0', 'S3', 'S7'])).toEqual(['S0', 'S3', 'S7']);
      },
      20_000,
    );
  }

  itNative(
    'a second bit written before the scan that takes the first, however long that scan is, keeps both',
    async () => {
      const slow = compileSingleFileWithTask(SOURCE, 'ST', { sourceRef: 'src/main.st', programName: 'Main', intervalMs: 2500 });
      await open(native);
      await adapter.stop();
      await adapter.loadProgram(slow.zplcFile);
      await adapter.start();
      await new Promise((resolve) => setTimeout(resolve, 200)); // the first scan has run: the next one is far
      await api.setValue(0, true, 'BOOL', undefined, 0);
      await new Promise((resolve) => setTimeout(resolve, 1300));
      await api.setValue(0, true, 'BOOL', undefined, 3);
      await dom.waitFor(async () => expect((await adapter.peek(0, 1))[0]).toBe(0b1001), { timeout: 6_000 });
    },
    15_000,
  );

  itNative('writes a value once without touching the other bits, and refuses it while a force holds the byte', async () => {
    await open(native);
    await dom.act(() => api.setValue(0, true, 'BOOL', undefined, 0));
    await dom.act(() => api.setValue(0, true, 'BOOL', undefined, 3));
    expect((await settle())(['S0', 'S3', 'S7'])).toEqual(['S0', 'S3']);
    await dom.act(() => api.toggleForceValue('B0', 0, true, 'BOOL', true, undefined, 0));
    await expect(api.setValue(0, false, 'BOOL', undefined, 3)).rejects.toThrow('the force on B0 holds this byte');
    expect((await settle())(['S0', 'S3', 'S7'])).toEqual(['S0', 'S3']);
  });
});
