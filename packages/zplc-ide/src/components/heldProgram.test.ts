// FLW-003: a board that holds another program is never taken for one that holds the current build.
import { describe, expect, it } from 'bun:test';

import { crc32 } from '../runtime/link/frame';
import { twinPrograms } from '../test/twinPrograms';
import { heldProgramOf } from './heldProgram';

const boardWith = (file: Uint8Array) => ({ heldProgram: async () => ({ loaded: true, size: file.length, crc32: crc32(file) }) });

describe('FLW-003 which program a board holds, by the real compiler', () => {
  for (const { name, onBoard, current } of twinPrograms())
    it(`does not take the program of the board for the current build: ${name}`, async () => {
      expect(onBoard).not.toEqual(current);
      expect(onBoard.length).toBe(current.length); // the pair is worth nothing if the size tells them apart
      for (const toRun of [false, true]) expect(await heldProgramOf(boardWith(onBoard), current, toRun)).not.toBe('current');
    });

  it('says "other" of a program of another size, "none" of an empty board and "untold" of a firmware that does not say', async () => {
    const [{ onBoard }] = twinPrograms() as [ReturnType<typeof twinPrograms>[number]];
    expect(await heldProgramOf(boardWith(onBoard.slice(1)), onBoard, true)).toBe('other');
    expect(await heldProgramOf({ heldProgram: async () => ({ loaded: false, size: 0, crc32: 0 }) }, onBoard, true)).toBe('none');
    expect(await heldProgramOf({ heldProgram: async () => null }, onBoard, true)).toBe('untold');
    expect(await heldProgramOf(null, onBoard, true)).toBe('untold');
  });
});
