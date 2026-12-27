/** A small model of the firmware shell (shell.c and shell_cmds.c) for the tests of a checked line. */

export const PROMPT = 'zplc:~$ ';
const WIDTH = 80;

export type Action = [string, ...(string | number)[]];

export const COMMANDS = [
  'zplc dbg force set 0x1000 01',
  'zplc dbg force clear 0x1000',
  'zplc dbg poke 0x28 12',
  'zplc dbg peek 0x1000 4',
  'zplc config set modbus_id 12',
  'zplc config set wifi_ssid plant',
  'zplc load 136',
  'zplc data 01020304',
  'zplc cert chunk 68756e746572',
  'wifi connect -s "net" -k 1 -p "hunter 22"',
];

// command path -> [mandatory including command name, optional]; mandatory 0 is SHELL_CMD (no count check)
const HANDLERS: Array<[string[], number, number]> = [
  [['zplc', 'dbg', 'force', 'set'], 3, 0],
  [['zplc', 'dbg', 'force', 'clear'], 2, 0],
  [['zplc', 'dbg', 'force', 'clear_all'], 0, 0],
  [['zplc', 'dbg', 'poke'], 3, 0],
  [['zplc', 'dbg', 'peek'], 2, 1],
  [['zplc', 'config', 'set'], 3, 0],
  [['zplc', 'load'], 2, 0],
  [['zplc', 'data'], 2, 0],
  [['zplc', 'cert', 'chunk'], 2, 0],
  [['wifi', 'connect'], 0, 0],
];

export function tokensAndQuote(line: string): { tokens: string[]; quote: string } {
  // tokensOf above cannot return an open quote from the inner loop; scan it as the firmware parser does
  const tokens: string[] = [];
  let index = 0;
  const length = line.length;
  let open = '';
  while (index < length) {
    while (index < length && /\s/.test(line[index]!)) index += 1;
    if (index >= length) break;
    let out = '';
    let quote = '';
    while (index < length) {
      const char = line[index]!;
      if (!quote) {
        if (/\s/.test(char)) break;
        if (char === '\\') {
          index += 1;
          if (index < length) {
            out += line[index]!;
            index += 1;
          }
          continue;
        }
        if (char === "'" || char === '"') {
          quote = char;
          index += 1;
          continue;
        }
        out += char;
        index += 1;
        continue;
      }
      if (char === quote) {
        quote = '';
        index += 1;
        continue;
      }
      if (char === '\\') {
        const next = index + 1 < length ? line[index + 1]! : '';
        if (next === quote) {
          out += quote;
          index += 2;
          continue;
        }
        if (next === '0') {
          let end = index + 2;
          let value = 0;
          let digits = 0;
          while (end < length && digits < 3 && /[0-7]/.test(line[end]!)) {
            value = ((value << 3) | Number(line[end])) & 0xff;
            end += 1;
            digits += 1;
          }
          if (digits) {
            out += String.fromCharCode(value);
            index = end;
            continue;
          }
        }
        if (next === 'x') {
          let end = index + 2;
          let value = 0;
          let digits = 0;
          while (end < length && digits < 2 && /[0-9a-fA-F]/.test(line[end]!)) {
            value = (value << 4) | Number.parseInt(line[end]!, 16);
            end += 1;
            digits += 1;
          }
          if (digits) {
            out += String.fromCharCode(value);
            index = end;
            continue;
          }
        }
        out += '\\';
        index += 1;
        continue;
      }
      out += char;
      index += 1;
    }
    if (quote) open = quote;
    tokens.push(out);
  }
  return { tokens, quote: open };
}

export function allowed(action: Action, expected: Action): boolean {
  if (JSON.stringify(action) === JSON.stringify(expected)) return true;
  return action[0] === 'peek' && expected[0] === 'peek' && action[1] === expected[1];
}

const COMMAND_TREE: Record<string, string[]> = {
  '': ['zplc', 'shell', 'help', 'history'],
  zplc: [
    'load',
    'data',
    'start',
    'stop',
    'status',
    'reset',
    'version',
    'link',
    'dbg',
    'config',
    'cert',
    'net',
    'wifi',
    'ntp',
    'mqtt',
    'comm',
    'sched',
    'sys',
    'adc',
    'hil',
  ],
  'zplc dbg': [
    'pause',
    'resume',
    'step',
    'bp',
    'force',
    'peek',
    'mpeek',
    'poke',
    'ticks',
    'mem',
    'info',
    'task',
    'watch',
    'timer',
    'trace',
  ],
  'zplc dbg force': ['set', 'clear', 'clear_all', 'list'],
  'zplc dbg bp': ['add', 'remove', 'clear', 'list'],
  'zplc dbg trace': ['arm', 'status', 'dump', 'clear'],
  'zplc config': ['get', 'set', 'save', 'reset'],
  'zplc cert': ['begin', 'chunk', 'commit', 'erase', 'status'],
  'zplc net': ['status'],
  'zplc wifi': ['connect'],
  'zplc ntp': ['status', 'enable', 'disable', 'server', 'sync'],
  'zplc mqtt': ['status', 'reset_backoff'],
  'zplc comm': ['map', 'set', 'clear'],
  'zplc sched': ['status', 'tasks', 'load', 'data'],
  'zplc sys': ['info', 'build', 'io', 'reset', 'reboot'],
  'zplc adc': ['temp', 'read'],
  'zplc hil': ['mode', 'status', 'watch', 'reset'],
  shell: ['echo', 'backends', 'history', 'resize', 'colors', 'vt100', 'prompt', 'stats'],
  'shell echo': ['on', 'off'],
};

function tabComplete(line: number[], pos: number): { line: number[]; pos: number } {
  const text = line.map((code) => String.fromCharCode(code)).join('');
  const before = text.slice(0, pos);
  const { tokens, quote } = tokensAndQuote(before);
  if (quote) return { line, pos };
  let parent = '';
  let word = '';
  if (before !== '' && /\s/.test(before[before.length - 1]!)) parent = tokens.join(' ');
  else if (tokens.length) {
    parent = tokens.slice(0, -1).join(' ');
    word = tokens[tokens.length - 1]!;
  }
  const choices = (COMMAND_TREE[parent] ?? []).filter((name) => name.startsWith(word));
  if (!choices.length) return { line, pos };
  if (choices.length === 1) {
    const insert = choices[0]!.slice(word.length);
    let replacement = text.slice(0, pos) + insert;
    let at = pos + insert.length;
    if (at >= text.length || !/\s/.test(text[at]!)) {
      replacement += ' ';
      at += 1;
    } else at += 1;
    const bytes = Array.from(replacement, (char) => char.charCodeAt(0));
    return { line: bytes, pos: at };
  }
  let common = choices[0]!;
  for (const choice of choices.slice(1)) while (!choice.startsWith(common)) common = common.slice(0, -1);
  const insert = common.slice(word.length);
  if (!insert) return { line, pos };
  const replacement = text.slice(0, pos) + insert + text.slice(pos);
  return { line: Array.from(replacement, (char) => char.charCodeAt(0)), pos: pos + insert.length };
}

export class SimShell {
  rx = '';
  line: number[] = [];
  pos = 0;
  echo = true;
  lastNl = 0;
  esc = 0;
  history: string[] = [];
  historyAt = -1;
  actions: Action[] = [];
  executed: string[][] = [];
  logs = true;
  isOpen = true;
  private listener: ((chunk: Buffer) => void) | undefined;
  private pending: string[] = [];

  on(_event: 'data', listener: (chunk: Buffer) => void): void {
    this.listener = listener;
    for (const chunk of this.pending) listener(Buffer.from(chunk, 'latin1'));
    this.pending = [];
  }

  private out(text: string): void {
    this.rx += text;
    if (this.listener) this.listener(Buffer.from(text, 'latin1'));
    else this.pending.push(text);
  }

  /** Write a log line as the shell does: erase the current line, print the log, reprint prompt and line. */
  logLine(text: string): void {
    const line = this.line.map((c) => String.fromCharCode(c)).join('');
    const total = PROMPT.length + line.length;
    let out = '';
    const col = total % WIDTH;
    if (col) out += `\x1b[${col}D`;
    const rows = Math.floor(total / WIDTH);
    if (rows) out += `\x1b[${rows}A`;
    out += '\x1b[J';
    const log = text.endsWith('\n') ? text : `${text}\n`;
    out += log.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n');
    out += `\x1b[1;32m${PROMPT}\x1b[m`;
    if (this.echo) {
      for (let index = 0; index < line.length; index += 1) {
        out += line[index]!;
        if ((PROMPT.length + index + 1) % WIDTH === 0) out += '\r\n';
      }
      if (this.pos < line.length) out += `\x1b[${line.length - this.pos}D`;
    }
    this.out(out);
  }

  private emit(text: string): void {
    if (this.echo) this.out(text);
  }

  private wrap(): void {
    if (this.line.length > 0 && (PROMPT.length + this.line.length) % WIDTH === 0) this.emit('\r\n');
  }

  private insert(byte: number): void {
    this.line.splice(this.pos, 0, byte);
    this.pos += 1;
    this.emit(String.fromCharCode(byte));
    if (this.line.length === this.pos) this.wrap();
  }

  private backspace(): void {
    if (!this.line.length || this.pos === 0) return;
    this.line.splice(this.pos - 1, 1);
    this.pos -= 1;
    this.emit('\x1b[1D\x1b[J');
  }

  private delete(): void {
    if (this.pos >= this.line.length) return;
    this.line.splice(this.pos, 1);
    this.emit('\x1b[J');
  }

  private clear(): void {
    if (this.pos) this.emit(`\x1b[${this.pos}D`);
    this.line = [];
    this.pos = 0;
    this.emit('\x1b[J');
  }

  private wordRemove(): void {
    if (!this.line.length || this.pos === 0) return;
    let at = this.pos - 1;
    while (at >= 0 && this.line[at] === 0x20) at -= 1;
    while (at >= 0 && this.line[at] !== 0x20) at -= 1;
    const count = this.pos - (at + 1);
    this.line.splice(at + 1, this.pos - (at + 1));
    this.pos = at + 1;
    this.emit(`\x1b[${count}D\x1b7\x1b[J\x1b8`);
  }

  private recall(up: boolean): void {
    if (!this.history.length) return;
    if (this.historyAt < 0) {
      if (!up) return;
      this.historyAt = this.history.length;
    }
    this.historyAt = Math.max(0, Math.min(this.history.length, this.historyAt + (up ? -1 : 1)));
    if (this.historyAt >= this.history.length) {
      this.historyAt = -1;
      return;
    }
    const text = this.history[this.historyAt]!;
    this.line = Array.from(text, (c) => c.charCodeAt(0));
    this.pos = this.line.length;
    this.emit(`\x1b[${this.line.length}D\x1b[J${text}`);
  }

  write(data: string, callback?: (error?: Error | null) => void): void {
    callback?.();
    for (const character of data) {
      const byte = character.charCodeAt(0);
      if (byte > 127) continue;
      if (this.esc) {
        if (this.esc === 1 && byte === 0x5b) this.esc = 2;
        else if (this.esc === 1 && (byte === 0x62 || byte === 0x66)) {
          const direction = byte === 0x62 ? -1 : 1;
          let at = this.pos;
          let found = false;
          let count = 0;
          for (;;) {
            const index = at + count * direction;
            if (index < 0 || index >= this.line.length) break;
            const char = String.fromCharCode(this.line[index]!);
            if (/[a-zA-Z0-9]/.test(char)) found = true;
            else if (found) break;
            count += 1;
          }
          this.pos = Math.max(0, Math.min(this.line.length, at + direction * count));
          this.esc = 0;
        } else if (this.esc === 2) {
          if (byte === 0x44 || byte === 0x43) this.pos = Math.max(0, Math.min(this.line.length, this.pos + (byte === 0x44 ? -1 : 1)));
          else if (byte === 0x41) this.recall(true);
          this.esc = 0;
        } else this.esc = 0;
        continue;
      }
      if (byte === 10 || byte === 13) {
        if (this.lastNl === 0 || byte === this.lastNl) {
          this.lastNl = byte;
          this.out('\r\n');
          this.execute();
          this.out(PROMPT);
        }
        continue;
      }
      this.lastNl = 0;
      if (byte === 0) continue;
      if (byte === 27) {
        this.esc = 1;
        continue;
      }
      if (byte === 9) {
        const done = tabComplete(this.line, this.pos);
        this.line = done.line;
        this.pos = done.pos;
        this.emit(this.line.map((c) => String.fromCharCode(c)).join(''));
        continue;
      }
      if (byte === 8 || byte === 127) {
        this.backspace();
        continue;
      }
      if (byte === 21) {
        this.clear();
        continue;
      }
      if (byte === 23) {
        this.wordRemove();
        continue;
      }
      if (byte === 1) {
        this.emit(`\x1b[${this.pos}D`);
        this.pos = 0;
        continue;
      }
      if (byte === 5) {
        this.emit(`\x1b[${this.line.length - this.pos}C`);
        this.pos = this.line.length;
        continue;
      }
      if (byte === 6) {
        if (this.pos < this.line.length) {
          this.pos += 1;
          this.emit('\x1b[1C');
        }
        continue;
      }
      if (byte === 2) {
        if (this.pos > 0) {
          this.pos -= 1;
          this.emit('\x1b[1D');
        }
        continue;
      }
      if (byte === 4) {
        this.delete();
        continue;
      }
      if (byte === 11) {
        this.line = this.line.slice(0, this.pos);
        this.emit('\x1b[J');
        continue;
      }
      if (byte === 3) {
        this.clear();
        continue;
      }
      if (byte === 12) {
        this.emit('\x1b[H\x1b[2J');
        continue;
      }
      if (byte === 20) {
        this.logs = !this.logs;
        continue;
      }
      if (byte === 16) {
        this.recall(true);
        continue;
      }
      if (byte === 14) {
        this.recall(false);
        continue;
      }
      if (byte >= 32 && byte <= 126) this.insert(byte);
    }
  }

  close(callback: (error?: Error | null) => void): void {
    this.isOpen = false;
    callback();
  }

  private execute(): void {
    const raw = this.line.map((c) => String.fromCharCode(c)).join('');
    this.line = [];
    this.pos = 0;
    this.historyAt = -1;
    const text = raw.trim();
    if (text && (!this.history.length || this.history[this.history.length - 1] !== text)) this.history.push(text);
    const { tokens: parsed, quote } = tokensAndQuote(raw);
    if (quote) {
      this.out('not terminated: "\r\n');
      return;
    }
    if (!parsed.length) return;
    this.executed.push(parsed);
    if (parsed[0] === 'shell' && parsed[1] === 'echo' && parsed[2] === 'on') {
      this.echo = true;
      return;
    }
    if (parsed[0] === 'shell' && parsed[1] === 'echo' && parsed[2] === 'off') {
      this.echo = false;
      return;
    }
    let handler: [string[], number, number] | undefined;
    for (const entry of HANDLERS) {
      const [path] = entry;
      if (parsed.length >= path.length && path.every((part, at) => parsed[at] === part)) {
        handler = entry;
        break;
      }
    }
    if (!handler) {
      this.out(`${parsed[0]}: command not found\r\n`);
      return;
    }
    const [path, mandatory, optional] = handler;
    const args = parsed.slice(path.length);
    const argc = 1 + args.length;
    if (mandatory && !(argc >= mandatory && argc <= mandatory + optional)) {
      this.out(`${path[path.length - 1]}: wrong parameter count\r\n`);
      return;
    }
    const action = this.action(path.join(' '), args);
    if (!action) {
      this.out('ERROR: bad argument\r\n');
      return;
    }
    this.actions.push(action);
    this.out('OK: ran\r\n');
  }

  private number(text: string, base = 0): number | undefined {
    if (text === '') return 0;
    let sign = 1;
    let digits = text;
    if (digits[0] === '+' || digits[0] === '-') {
      sign = digits[0] === '-' ? -1 : 1;
      digits = digits.slice(1);
    }
    if (base === 0) {
      if (/^0[xX]/.test(digits)) {
        base = 16;
        digits = digits.slice(2);
      } else if (digits.startsWith('0') && digits.length > 1) {
        base = 8;
        digits = digits.slice(1);
      } else base = 10;
    }
    if (digits === '') return 0;
    if (base === 8 && !/^[0-7]+$/.test(digits)) return undefined;
    if (base === 10 && !/^[0-9]+$/.test(digits)) return undefined;
    if (base === 16 && !/^[0-9a-fA-F]+$/.test(digits)) return undefined;
    const value = Number.parseInt(digits, base);
    return Number.isFinite(value) ? sign * value : undefined;
  }

  private action(path: string, args: string[]): Action | undefined {
    const num = (text: string) => this.number(text, 0);
    if (path === 'zplc dbg force set' && args.length === 2) {
      const addr = num(args[0]!);
      if (addr === undefined || addr < 0 || addr > 0xffff || !args[1] || args[1].length % 2 || !/^[0-9a-fA-F]+$/.test(args[1]))
        return undefined;
      return ['force_set', addr, args[1].toLowerCase()];
    }
    if (path === 'zplc dbg force clear' && args.length === 1) {
      const addr = num(args[0]!);
      return addr !== undefined && addr >= 0 && addr <= 0xffff ? ['force_clear', addr] : undefined;
    }
    if (path === 'zplc dbg poke' && args.length === 2) {
      const addr = num(args[0]!);
      const value = num(args[1]!);
      return addr !== undefined && value !== undefined && addr >= 0 && addr < 0x5000 && value >= 0 && value <= 255
        ? ['poke', addr, value]
        : undefined;
    }
    if (path === 'zplc dbg peek' && (args.length === 1 || args.length === 2)) {
      const addr = num(args[0]!);
      const length = args.length === 2 ? num(args[1]!) : 16;
      return addr !== undefined && length !== undefined && addr >= 0 && addr + length <= 0x5000 && length >= 1 && length <= 256
        ? ['peek', addr, length]
        : undefined;
    }
    if (path === 'zplc config set' && args.length === 2) return ['config_set', args[0]!, args[1]!];
    if (path === 'zplc load' && args.length === 1) {
      const size = num(args[0]!);
      return size !== undefined && size >= 0 ? ['load', size] : undefined;
    }
    if (path === 'zplc data' && args.length === 1) return ['data', args[0]!.toLowerCase()];
    if (path === 'zplc cert chunk' && args.length === 1) return ['cert_chunk', args[0]!.toLowerCase()];
    if (path === 'zplc dbg force clear_all' && args.length === 0) return ['force_clear_all'];
    if (path === 'wifi connect') return ['wifi_connect'];
    return undefined;
  }
}
