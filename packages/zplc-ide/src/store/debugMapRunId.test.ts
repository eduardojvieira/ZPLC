import { describe, expect, test } from 'bun:test';
import { create } from 'zustand';
import { createDebugActions } from './debugActions';
import type { IDEState } from './ideStoreTypes';

const FILES = new Map([
  ['ld', { path: 'src/main.ld.json', language: 'LD', content: 'built' }],
  ['st', { path: 'src/a.st', language: 'ST', content: 'x := 1;' }],
]);

/** The actions alone over a minimal state: the store itself needs the bundled-project loader. */
const make = () =>
  create<IDEState>(
    (set, get, api) =>
      ({ compilerRunId: 7, loadedFiles: FILES, debug: { debugMap: null }, ...createDebugActions(set, get, api) }) as unknown as IDEState,
  );

describe('the run of the debug map', () => {
  test('FND-004 setDebugMap records the compiler run it was made in, and clearing the map clears it', () => {
    const store = make();
    store.getState().setDebugMap({ pou: {} } as never);
    expect(store.getState().debug.debugMapRunId).toBe(7);
    expect(store.getState().debug.debugMap).toEqual({ pou: {} } as never);
    // the text of the Ladder files the program was built from stays, whatever is edited after
    store.setState({ compilerRunId: 8, loadedFiles: new Map() });
    expect([...store.getState().debug.builtLadder!]).toEqual([['src/main.ld.json', 'built']]);
    expect(store.getState().debug.debugMapRunId).toBe(7);
    store.getState().setDebugMap(null);
    expect(store.getState().debug.debugMap).toBeNull();
    expect(store.getState().debug.debugMapRunId).toBeNull();
    expect(store.getState().debug.builtLadder).toBeUndefined();
  });
});
