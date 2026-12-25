// A text of any capacity in the simulation: read, written and forced through the check of the main process, with the real zplc_runtime.
// One request of the runtime reads or writes 64 bytes at most, and one variable that cannot be read leaves the others with their value.
import { expect } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { isAllowedNativeSimulationRequest } from '../../electron/security';
import { nativeScenarioLifecycle } from '../cli/nativeScenarioRuntime';
import { itNative } from '../cli/nativeRuntimeGuard';
import { compileMultiTaskProject } from '../compiler';
import { describePolledDebugVariable } from '../hooks/debugPollingPaths';
import { valueToBytes } from './debugAdapter';
import { NativeAdapter } from './nativeAdapter';

const SOURCE = `PROGRAM Main
VAR
  Count : INT;
  Plain : STRING := 'plain';
  Longest : STRING[255];
  Seen : STRING[255];
END_VAR
Count := Count + 1;
Seen := Longest;
END_PROGRAM
`;

itNative('reads, writes and forces a text of 255 characters, and an unreadable variable leaves the others', async () => {
  const root = await mkdtemp(join(tmpdir(), 'zplc-native-strings-'));
  const { supervisor } = nativeScenarioLifecycle(process.env, root);
  const adapter = new NativeAdapter({
    startSession: (...args) => supervisor.startSession(...args),
    stopSession: (...args) => supervisor.stopSession(...args),
    request: (message) => {
      if (!isAllowedNativeSimulationRequest(message)) throw new Error(`the main process refuses ${message.method}`);
      return supervisor.request(message);
    },
  });
  try {
    const built = compileMultiTaskProject(
      {
        schemaVersion: 2,
        name: 'Texts',
        version: '1.0.0',
        target: { board: 'posix' },
        tasks: [{ name: 'Main', trigger: 'cyclic', interval_ms: 10, priority: 1, programs: ['Main.st'] }],
      } as never,
      [{ name: 'Main.st', content: SOURCE, language: 'ST' }],
    );
    await adapter.connect();
    await adapter.loadProgram(built.zplcFile);
    let now = -10;
    const scan = () => adapter.scenarioStep((now += 10));
    const watched = (name: string) => describePolledDebugVariable(built.debugMap!, name)!;
    const nowhere = { ...watched('Longest'), name: 'Nowhere', address: 0xfff0 };
    const all = [...['Count', 'Plain', 'Longest', 'Seen'].map(watched), nowhere];
    const read = async () => (await adapter.readWatchVariables(all)).map((variable) => variable.value);
    await scan();
    expect(await read()).toEqual([expect.any(Number), 'plain', '', '', undefined]);

    const { address, maxLength } = watched('Longest');
    const text = (letter: string) => letter.repeat(255);
    await adapter.pokeN(address, valueToBytes(text('w'), 'STRING', maxLength));
    await scan();
    expect((await read()).slice(1, 4)).toEqual(['plain', text('w'), text('w')]);

    await adapter.forceValue(address, valueToBytes(text('f'), 'STRING', maxLength));
    await scan();
    expect((await read()).slice(1, 4)).toEqual(['plain', text('f'), text('f')]);
    expect(await adapter.listForcedValues()).toHaveLength(1);

    await expect(adapter.readWatchVariables([nowhere])).rejects.toThrow(); // nothing could be read: that is a failure
  } finally {
    await adapter.disconnect().catch(() => undefined);
    await supervisor.stopSession().catch(() => undefined);
    await rm(root, { recursive: true, force: true });
  }
});
