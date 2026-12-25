// FLW-003: a board that holds another program is never taken for one that holds the current build.
import { describe, expect, it } from 'bun:test';

import { crc32 } from '../runtime/link/frame';
import { asOldCompiler, compiled, pairsBesideTheCode, twinPrograms } from '../test/twinPrograms';
import { heldProgramOf } from './heldProgram';

const boardWith = (file: Uint8Array) => ({ heldProgram: async () => ({ loaded: true, size: file.length, crc32: crc32(file) }) });

describe('FLW-003 which program a board holds, by the real compiler', () => {
  for (const { name, onBoard, current } of twinPrograms())
    it(`does not take the program of the board for the current build: ${name}`, async () => {
      expect(onBoard).not.toEqual(current);
      expect(onBoard.length).toBe(current.length); // the pair is worth nothing if the size tells them apart
      for (const toRun of [false, true]) expect(await heldProgramOf(boardWith(onBoard), current, toRun)).toBe('other');
    });

  for (const { name, onBoard, current } of pairsBesideTheCode())
    it(`nor one that differs only in ${name}`, async () => {
      expect(onBoard).not.toEqual(current);
      expect(await heldProgramOf(boardWith(onBoard), current, true)).toBe('other');
    });

  it('takes the same file for the current build, and a build of the same project makes the same file', async () => {
    const { current } = twinPrograms()[0]!;
    expect(await heldProgramOf(boardWith(twinPrograms()[0]!.current), current, true)).toBe('current');
  });

  it('takes a name, a comment and the settings that a deploy does not carry for no difference: the files are the same', () => {
    const plain = compiled('N := N + 1;', { declared: 'VAR N : INT; END_VAR' });
    expect(compiled('M := M + 1; (* one more *)', { declared: 'VAR M : INT; END_VAR' })).toEqual(plain);
    const config = { communication: { modbus: { enabled: true, unitId: 7, tcpPort: 1502 } } };
    expect(compiled('N := N + 1;', { declared: 'VAR N : INT; END_VAR', config })).toEqual(plain);
  });

  describe('with a file that 2.0.x made', () => {
    it('the files of a twin pair have the same size and the same CRC-32, so nothing tells them apart', () => {
      for (const { onBoard, current } of twinPrograms()) {
        const [a, b] = [asOldCompiler(onBoard), asOldCompiler(current)];
        expect(a).not.toEqual(b);
        expect([a.length, crc32(a)]).toEqual([b.length, crc32(b)]);
      }
    });

    it('on the board, it is never the current build, not even the one of the same program', async () => {
      for (const { onBoard, current } of twinPrograms())
        for (const old of [onBoard, current]) expect(await heldProgramOf(boardWith(asOldCompiler(old)), current, true)).toBe('other');
    });

    it('on both sides, the board does not say which one it holds', async () => {
      for (const { onBoard, current } of twinPrograms())
        expect(await heldProgramOf(boardWith(asOldCompiler(onBoard)), asOldCompiler(current), true)).toBe('untold');
    });
  });

  it('says "other" of a program of another size, "none" of an empty board and "untold" of a firmware that does not say', async () => {
    const { onBoard } = twinPrograms()[0]!;
    expect(await heldProgramOf(boardWith(onBoard.slice(1)), onBoard, true)).toBe('other');
    expect(await heldProgramOf({ heldProgram: async () => ({ loaded: false, size: 0, crc32: 0 }) }, onBoard, true)).toBe('none');
    expect(await heldProgramOf({ heldProgram: async () => null }, onBoard, true)).toBe('untold');
    expect(await heldProgramOf(null, onBoard, true)).toBe('untold');
  });
});
