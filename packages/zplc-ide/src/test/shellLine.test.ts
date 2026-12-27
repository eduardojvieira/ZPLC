import { describe, expect, it } from 'bun:test';

import { shellLine } from './shellLine';

function capture(): { type: (text: string) => void; output: () => string; ran: string[] } {
  let text = '';
  const ran: string[] = [];
  const type = shellLine(
    (chunk) => {
      text += chunk;
    },
    (line) => ran.push(line),
  );
  return { type, output: () => text, ran };
}

describe('the shell double behaves as the firmware shell', () => {
  it('with echo off prints no echo, and the refusal prints only not terminated', () => {
    const shell = capture();
    shell.type('shell echo off\r');
    const before = shell.output().length;
    shell.type('zz"\r');
    expect(shell.output().slice(before)).toBe('\r\nnot terminated: "\r\n\x1b[1;32mzplc:~$ \x1b[m');
  });

  it('with echo on echoes the line once, then the refusal', () => {
    const shell = capture();
    shell.type('zz1"\r');
    expect(shell.output()).toBe('zz1"\r\nnot terminated: "\r\n\x1b[1;32mzplc:~$ \x1b[m');
  });

  it('consumes the tilde of the ESC [ n ~ states', () => {
    const shell = capture();
    shell.type('abc\x1b[3~');
    shell.type('\r');
    expect(shell.ran).toEqual(['abc']);
  });

  it('moves by word like the firmware on alt-b and alt-f', () => {
    for (const [keys, line] of [
      ['abc def\x1bbX\r', 'abcX def'],
      ['abc..def\x1bbX\r', 'abc.X.def'],
      ['abc def\x1bfX\r', 'abc defX'],
    ] as const) {
      const shell = capture();
      shell.type(keys);
      expect(shell.ran).toEqual([line]);
    }
  });

  it('consumes the tilde of the ESC [ n ~ states', () => {
    const home = capture();
    home.type('abc\x1b[1~X\r');
    expect(home.ran).toEqual(['Xabc']);
    const end = capture();
    end.type('abc\x1b[4~X\r');
    expect(end.ran).toEqual(['abcX']);
    const remove = capture();
    remove.type('abc\x1b[3~X\r');
    expect(remove.ran).toEqual(['abcX']);
  });

  it('completes a command with Tab and lists options of an ambiguous prefix', () => {
    const shell = capture();
    shell.type('zplc db\t');
    expect(shell.output()).toContain('g ');
    shell.type('\r');
    expect(shell.ran).toEqual(['zplc dbg']);

    const options = capture();
    options.type('zplc ');
    options.type('\t');
    expect(options.output()).toContain('load');
    expect(options.output()).toContain('start');
    expect(options.output()).toContain('zplc ');
  });
});
