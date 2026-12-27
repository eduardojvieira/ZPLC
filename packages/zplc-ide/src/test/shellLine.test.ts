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
    expect(shell.output().slice(before)).toBe('\r\nnot terminated: "\r\n');
  });

  it('with echo on echoes the line once, then the refusal', () => {
    const shell = capture();
    shell.type('zz1"\r');
    expect(shell.output()).toBe('zz1"\r\nnot terminated: "\r\n');
  });

  it('consumes the tilde of the ESC [ n ~ states', () => {
    const shell = capture();
    shell.type('abc\x1b[3~');
    shell.type('\r');
    expect(shell.ran).toEqual(['abc']);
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
