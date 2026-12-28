// FLW-003: a board that holds another program is never taken for one that holds the current build.
import { describe, expect, it, jest } from 'bun:test';

import { crc32 } from '../runtime/link/frame';
import { asOldCompiler, compiled, pairsBesideTheCode, twinPrograms } from '../test/twinPrograms';
import { heldProgramOf, repeatUntilAnswered } from './heldProgram';

const boardWith = (file: Uint8Array) => ({ heldProgram: async () => ({ loaded: true, size: file.length, crc32: crc32(file) }) });

describe('FLW-003 which program a board holds, by the real compiler', () => {
  for (const { name, onBoard, current } of twinPrograms())
    it(`does not take the program of the board for the current build: ${name}`, async () => {
      expect(onBoard).not.toEqual(current);
      expect(onBoard.length).toBe(current.length); // the pair is worth nothing if the size tells them apart
      expect(await heldProgramOf(boardWith(onBoard), current)).toBe('other');
    });

  for (const { name, onBoard, current } of pairsBesideTheCode())
    it(`nor one that differs only in ${name}`, async () => {
      expect(onBoard).not.toEqual(current);
      expect(await heldProgramOf(boardWith(onBoard), current)).toBe('other');
    });

  it('takes the same file for the current build, and a build of the same project makes the same file', async () => {
    const { current } = twinPrograms()[0]!;
    expect(await heldProgramOf(boardWith(twinPrograms()[0]!.current), current)).toBe('current');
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
        for (const old of [onBoard, current]) expect(await heldProgramOf(boardWith(asOldCompiler(old)), current)).toBe('other');
    });

    it('on both sides, the board does not say which one it holds', async () => {
      for (const { onBoard, current } of twinPrograms())
        expect(await heldProgramOf(boardWith(asOldCompiler(onBoard)), asOldCompiler(current))).toBe('untold');
    });
  });

  it('says "other" of a program of another size, "none" of an empty board and "untold" of a firmware that does not say', async () => {
    const { onBoard } = twinPrograms()[0]!;
    expect(await heldProgramOf(boardWith(onBoard.slice(1)), onBoard)).toBe('other');
    expect(await heldProgramOf({ heldProgram: async () => ({ loaded: false, size: 0, crc32: 0 }) }, onBoard)).toBe('none');
    expect(await heldProgramOf({ heldProgram: async () => null }, onBoard)).toBe('untold');
    expect(await heldProgramOf(null, onBoard)).toBe('untold');
  });
});

function fakePage(initiallyHidden: boolean) {
  let hidden = initiallyHidden;
  const listeners = new Set<() => void>();
  const document = {
    get hidden() {
      return hidden;
    },
    addEventListener: (type: string, listener: () => void) => {
      if (type === 'visibilitychange') listeners.add(listener);
    },
    removeEventListener: (type: string, listener: () => void) => {
      if (type === 'visibilitychange') listeners.delete(listener);
    },
  };
  return {
    document,
    setHidden: (next: boolean) => {
      hidden = next;
      listeners.forEach((listener) => listener());
    },
  };
}

const flush = async () => {
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
};

describe('P4 repeatUntilAnswered stops while the page is hidden and passes already run', () => {
  it('asks nothing on the next turn while hidden, and asks again when the page is shown', async () => {
    jest.useFakeTimers();
    const page = fakePage(false);
    const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
    Object.defineProperty(globalThis, 'document', { configurable: true, writable: true, value: page.document });
    let asks = 0;
    let stop: () => void = () => undefined;
    try {
      stop = repeatUntilAnswered(async () => {
        asks += 1;
        return false;
      });
      jest.advanceTimersByTime(0);
      await flush();
      expect(asks).toBe(1);

      page.setHidden(true);
      jest.advanceTimersByTime(150);
      await flush();
      expect(asks).toBe(1);

      page.setHidden(false);
      jest.advanceTimersByTime(1);
      await flush();
      expect(asks).toBe(2);
    } finally {
      stop();
      jest.useRealTimers();
      if (previousDocument === undefined) delete (globalThis as { document?: unknown }).document;
      else Object.defineProperty(globalThis, 'document', previousDocument);
    }
  });

  it('waits when a pass ends after the page is hidden, and asks again as soon as it is shown', async () => {
    jest.useFakeTimers();
    const page = fakePage(false);
    const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
    Object.defineProperty(globalThis, 'document', { configurable: true, writable: true, value: page.document });
    let asks = 0;
    let stop: () => void = () => undefined;
    const first = Promise.withResolvers<boolean>();
    try {
      stop = repeatUntilAnswered(async () => {
        asks += 1;
        return asks === 1 ? first.promise : false;
      });
      jest.advanceTimersByTime(0);
      await flush();
      expect(asks).toBe(1);

      page.setHidden(true);
      first.resolve(false);
      await flush();

      page.setHidden(false);
      jest.advanceTimersByTime(1);
      await flush();
      expect(asks).toBe(2);
    } finally {
      stop();
      jest.useRealTimers();
      if (previousDocument === undefined) delete (globalThis as { document?: unknown }).document;
      else Object.defineProperty(globalThis, 'document', previousDocument);
    }
  });
});
