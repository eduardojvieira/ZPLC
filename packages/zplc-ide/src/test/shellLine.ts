/**
 * The line of the firmware's shell, for the tests whose board is a script: it echoes what is typed before Enter, edits the line with
 * the keys of the Zephyr shell (Ctrl+U clears it, Backspace and Delete erase, Ctrl+W removes a word, ...), and refuses a line with an
 * open quote. `run` gets each whole line as the shell gives it to a command, without its quotes or escapes; what it sends is its
 * answer, with or without the echo of the line.
 */
const PROMPT_COLUMNS = 'zplc:~$ '.length;
const TERMINAL_COLUMNS = 80;
const PROMPT = '\x1b[1;32mzplc:~$ \x1b[m';

interface ParsedLine {
  args: string[];
  openQuote: string | null;
}

interface CommandNode {
  children?: Record<string, CommandNode>;
}

const leaf: CommandNode = {};
const node = (...names: string[]): CommandNode => ({ children: Object.fromEntries(names.map((name) => [name, leaf])) });
const group = (children: Record<string, CommandNode>): CommandNode => ({ children });

/** The command tree of the firmware shell that tab completion walks. */
const COMMANDS: CommandNode = group({
  clear: leaf,
  date: leaf,
  device: leaf,
  emu: leaf,
  help: leaf,
  history: leaf,
  kernel: leaf,
  rem: leaf,
  resize: leaf,
  retval: leaf,
  shell: group({ echo: node('off', 'on') }),
  zplc: group({
    load: leaf,
    data: leaf,
    start: leaf,
    stop: leaf,
    status: leaf,
    reset: leaf,
    version: leaf,
    link: leaf,
    dbg: group({
      pause: leaf,
      resume: leaf,
      step: leaf,
      bp: node('add', 'remove', 'clear', 'list'),
      force: node('set', 'clear', 'clear_all', 'list'),
      peek: leaf,
      mpeek: leaf,
      poke: leaf,
      ticks: leaf,
      mem: leaf,
      info: leaf,
      task: leaf,
      watch: leaf,
      timer: leaf,
      trace: node('arm', 'status', 'dump', 'clear'),
    }),
    config: node('get', 'set', 'save', 'reset'),
    cert: node('begin', 'chunk', 'commit', 'erase', 'status'),
    net: node('status'),
    wifi: node('connect'),
    ntp: node('status', 'enable', 'disable', 'server', 'sync'),
    mqtt: node('status', 'reset_backoff'),
    comm: node('map', 'set', 'clear'),
    sched: node('status', 'tasks', 'load', 'data'),
    sys: node('info', 'build', 'io', 'reset', 'reboot'),
    adc: node('temp', 'read'),
  }),
});

function parseLine(text: string): ParsedLine {
  const args: string[] = [];
  let token = '';
  let inToken = false;
  let quote = '';
  for (let index = 0; index < text.length; index++) {
    const character = text[index]!;
    if (quote !== '') {
      if (character === quote) {
        quote = '';
        continue;
      }
      if (character === '\\' && index + 1 < text.length) {
        const next = text[index + 1]!;
        if (next === quote) {
          token += next;
          index += 1;
          continue;
        }
        if (next === 'x' && /^[0-9a-fA-F]{2}$/.test(text.slice(index + 2, index + 4))) {
          token += String.fromCharCode(Number.parseInt(text.slice(index + 2, index + 4), 16));
          index += 3;
          continue;
        }
        if (next === '0' && /^[0-7]{1,3}$/.test(text.slice(index + 2, index + 5))) {
          const digits = /^[0-7]{1,3}/.exec(text.slice(index + 2))![0];
          token += String.fromCharCode(Number.parseInt(digits, 8));
          index += 1 + digits.length;
          continue;
        }
      }
      if (character === '\\' && index + 1 < text.length) {
        token += text[index + 1];
        index += 1;
        continue;
      }
      token += character;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      inToken = true;
      continue;
    }
    if (character === '\\' && index + 1 < text.length) {
      token += text[index + 1];
      inToken = true;
      index += 1;
      continue;
    }
    if (/\s/.test(character)) {
      if (inToken) {
        args.push(token);
        token = '';
        inToken = false;
      }
      continue;
    }
    token += character;
    inToken = true;
  }
  if (inToken) args.push(token);
  return { args, openQuote: quote === '' ? null : quote };
}

export interface ShellLineOptions {
  /** Deliver the shell's output one byte at a time, each after this many milliseconds, as a serial line does. */
  byteMs?: number;
}

export interface ShellLine {
  (typed: string): void;
  /** A line of the log of the board: the shell erases the line being typed, prints the log, and prints its prompt and the line again. */
  log(text: string): void;
  /** What is in the line buffer at this moment. */
  line(): string;
}

export function shellLine(
  send: (text: string) => void,
  run: (line: string, reply: (text: string) => void) => void,
  options: ShellLineOptions = {},
): ShellLine {
  let line = '';
  let cursor = 0;
  let echo = true;
  let insertMode = false;
  let lastNl: string | null = null;
  let escapeState = 0;
  const history: string[] = [];
  let historyAt: number | null = null;
  let historyBackup = '';
  const byteMs = options.byteMs ?? 0;
  let due = 0;
  const queue: Array<{ character: string; at: number }> = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = (): void => {
    if (timer !== null || queue.length === 0) return;
    const wait = Math.max(0, Math.ceil(queue[0]!.at - Date.now()));
    timer = setTimeout(() => {
      timer = null;
      const now = Date.now();
      while (queue.length > 0 && queue[0]!.at <= now + 0.001) send(queue.shift()!.character);
      schedule();
    }, wait);
  };
  const emit = (text: string): void => {
    if (byteMs <= 0) {
      send(text);
      return;
    }
    for (const character of text) {
      due = Math.max(due, Date.now()) + byteMs;
      queue.push({ character, at: due });
    }
    schedule();
  };

  const cell = (position: number): { row: number; col: number } => ({
    row: Math.floor((position + PROMPT_COLUMNS) / TERMINAL_COLUMNS) + 1,
    col: ((position + PROMPT_COLUMNS) % TERMINAL_COLUMNS) + 1,
  });
  const wrapped = (text: string): string => {
    let out = '';
    for (let index = 0; index < text.length; index++) {
      out += text[index]!;
      if ((PROMPT_COLUMNS + index + 1) % TERMINAL_COLUMNS === 0) out += '\r\n';
    }
    return out;
  };
  const writeLog = (text: string): void => {
    const at = cell(cursor);
    let out = '';
    if (at.col > 1) out += `\x1b[${at.col - 1}D`;
    if (at.row > 1) out += `\x1b[${at.row - 1}A`;
    out += `\x1b[J${text.endsWith('\n') ? text : `${text}\r\n`}${PROMPT}`;
    if (echo) {
      out += wrapped(line);
      const end = cell(line.length);
      if (end.row > at.row) out += `\x1b[${end.row - at.row}A`;
      else if (end.row < at.row) out += `\x1b[${at.row - end.row}B`;
      if (end.col > at.col) out += `\x1b[${end.col - at.col}D`;
      else if (end.col < at.col) out += `\x1b[${at.col - end.col}C`;
    }
    emit(out);
  };

  const outFor = (typed: string): void => {
    let output = '';
    const flush = (): void => {
      if (output !== '') {
        emit(output);
        output = '';
      }
    };
    const move = (delta: number): void => {
      if (delta === 0) return;
      const from = cell(cursor);
      const to = cell(cursor + delta);
      const rows = to.row - from.row;
      const columns = to.col - from.col;
      if (rows !== 0) output += `\x1b[${Math.abs(rows)}${rows > 0 ? 'B' : 'A'}`;
      if (columns !== 0) output += `\x1b[${Math.abs(columns)}${columns > 0 ? 'C' : 'D'}`;
      cursor += delta;
    };
    const clearEos = (): void => {
      output += '\x1b[J';
    };
    const fullLine = (): boolean => (line.length + PROMPT_COLUMNS) % TERMINAL_COLUMNS === 0;
    const cursorInEmptyLine = (): boolean => (cursor * (echo ? 1 : 0) + PROMPT_COLUMNS) % TERMINAL_COLUMNS === 0;
    const nextLine = (): void => {
      output += '\r\n';
    };
    const cursorHome = (): void => move(-cursor);
    const cursorEnd = (): void => move(line.length - cursor);
    const reprintFromCursor = (diff: number, dataRemoved: boolean): void => {
      if (dataRemoved) clearEos();
      if (echo) {
        const lineLength = line.length + PROMPT_COLUMNS;
        const bufferPosition = cursor + PROMPT_COLUMNS;
        if (Math.floor(bufferPosition / TERMINAL_COLUMNS) !== Math.floor(lineLength / TERMINAL_COLUMNS)) {
          let at = cursor;
          let position = bufferPosition;
          while (position < lineLength) {
            if (position++ % TERMINAL_COLUMNS === 0) nextLine();
            output += line[at++] ?? '';
          }
        } else {
          output += line.slice(cursor);
        }
      }
      cursor = line.length;
      if (fullLine() && ((dataRemoved && diff > 0) || !dataRemoved)) nextLine();
      move(-diff);
    };
    const charDelete = (): void => {
      const diff = line.length - cursor;
      if (diff === 0) return;
      line = line.slice(0, cursor) + line.slice(cursor + 1);
      reprintFromCursor(diff - 1, true);
    };
    const charBackspace = (): void => {
      if (line.length === 0 || cursor === 0) return;
      move(-1);
      charDelete();
    };
    const charInsert = (character: string): void => {
      if (echo && insertMode && line.length !== cursor) {
        line = line.slice(0, cursor) + character + line.slice(cursor + 1);
        cursor += 1;
        if (echo) {
          output += character;
          if (cursorInEmptyLine()) nextLine();
        }
        return;
      }
      const after = line.length - cursor;
      line = line.slice(0, cursor) + character + line.slice(cursor);
      if (!echo) {
        cursor += 1;
        return;
      }
      reprintFromCursor(after, false);
    };
    const deleteFromCursor = (): void => {
      line = line.slice(0, cursor);
      clearEos();
    };
    const wordRemove = (): void => {
      if (line.length === 0 || cursor === 0) return;
      let at = cursor - 1;
      let count = 0;
      while (at >= 0 && line[at] === ' ') {
        count += 1;
        at -= 1;
      }
      while (at >= 0 && line[at] !== ' ') {
        count += 1;
        at -= 1;
      }
      line = line.slice(0, cursor - count) + line.slice(cursor);
      move(-count);
      output += '\x1b7';
      if (echo) output += line.slice(cursor);
      clearEos();
      output += '\x1b8';
    };
    const ctrl = (character: string): void => {
      switch (character) {
        case '\x01': // Ctrl+A
          cursorHome();
          break;
        case '\x02': // Ctrl+B
          if (cursor > 0) move(-1);
          break;
        case '\x03': {
          // Ctrl+C
          cursorEnd();
          if (!cursorInEmptyLine()) nextLine();
          line = '';
          cursor = 0;
          break;
        }
        case '\x04': // Ctrl+D
          charDelete();
          break;
        case '\x05': // Ctrl+E
          cursorEnd();
          break;
        case '\x06': // Ctrl+F
          if (cursor < line.length) move(1);
          break;
        case '\x0b': // Ctrl+K
          deleteFromCursor();
          break;
        case '\x0c': // Ctrl+L
          output += '\x1b[H\x1b[2J';
          output += line;
          cursorEnd();
          break;
        case '\x0e': {
          // Ctrl+N
          if (historyAt === null) break;
          historyAt += 1;
          if (historyAt >= history.length) {
            line = historyBackup;
            historyAt = null;
          } else line = history[historyAt]!;
          cursorHome();
          clearEos();
          if (echo) output += line;
          cursor = line.length;
          break;
        }
        case '\x10': {
          // Ctrl+P
          if (history.length === 0) break;
          if (historyAt === null) {
            historyBackup = line;
            historyAt = history.length - 1;
          } else if (historyAt > 0) historyAt -= 1;
          else break;
          line = history[historyAt]!;
          cursorHome();
          clearEos();
          if (echo) output += line;
          cursor = line.length;
          break;
        }
        case '\x15': // Ctrl+U
          cursorHome();
          line = '';
          clearEos();
          cursor = 0;
          break;
        case '\x17': // Ctrl+W
          wordRemove();
          break;
        default:
          break;
      }
    };
    const insertText = (text: string): void => {
      for (const character of text) charInsert(character);
    };
    const tabHandle = (): void => {
      if (!echo) return;
      const before = line.slice(0, cursor);
      const endsSpace = before.length === 0 || /\s$/.test(before);
      const parsed = parseLine(before);
      const args = parsed.args.slice();
      const current = endsSpace ? '' : (args.pop() ?? '');
      let entry: CommandNode | undefined = COMMANDS;
      for (const token of args) {
        entry = entry?.children?.[token];
        if (!entry) break;
      }
      const names = Object.keys(entry?.children ?? {}).filter((name) => name.startsWith(current));
      if (names.length === 0) return;
      if (names.length === 1) {
        const match = names[0]!;
        insertText(match.slice(current.length));
        const next = line[cursor];
        if (next === undefined || !/\s/.test(next)) insertText(' ');
        else move(1);
        return;
      }
      let common = names[0]!;
      for (const name of names.slice(1)) {
        let same = 0;
        while (same < common.length && same < name.length && common[same] === name[same]) same += 1;
        common = common.slice(0, same);
      }
      const longest = Math.max(...names.map((name) => name.length)) + 2;
      const columns = Math.max(1, Math.floor((TERMINAL_COLUMNS - 2) / longest));
      let index = 0;
      for (const name of names) {
        if (index % columns === 0) output += `\r\n  `;
        output += `\x1b[1;36m${name}\x1b[m`;
        const diff = longest - name.length - 2;
        if (diff > 0) output += `\x1b[${diff}C`;
        index += 1;
      }
      output += `\r\n${PROMPT}${line}`;
      if (common.length > current.length) insertText(common.slice(current.length));
    };
    const execute = (): void => {
      cursorEnd();
      if (!cursorInEmptyLine()) nextLine();
      flush();
      const raw = line.trim();
      line = '';
      cursor = 0;
      historyAt = null;
      if (raw !== '' && history.at(-1) !== raw) history.push(raw);
      const parsed = parseLine(raw);
      const whole = parsed.args.join(' ');
      if (parsed.openQuote !== null) {
        emit(`not terminated: ${parsed.openQuote}\r\n`);
        emit(PROMPT);
        return;
      }
      if (whole === '') return;
      if (whole === 'shell echo on') {
        echo = true;
        emit(PROMPT);
        return;
      }
      if (whole === 'shell echo off') {
        echo = false;
        emit(PROMPT);
        return;
      }
      run(whole, emit);
    };

    for (const character of typed) {
      const code = character.charCodeAt(0);
      if (escapeState === 2) {
        escapeState = 0;
        if (!echo) continue;
        if (character === 'A') {
          ctrl('\x10');
        } else if (character === 'B') {
          ctrl('\x0e');
        } else if (character === 'C') {
          if (cursor < line.length) move(1);
        } else if (character === 'D') {
          if (cursor > 0) move(-1);
        } else if (character === '4') {
          escapeState = 3;
          cursorEnd();
        } else if (character === 'F') {
          cursorEnd();
        } else if (character === '1') {
          escapeState = 3;
          cursorHome();
        } else if (character === 'H') {
          cursorHome();
        } else if (character === '2') {
          escapeState = 3;
          insertMode = !insertMode;
        } else if (character === 'L') {
          insertMode = !insertMode;
        } else if (character === '3') {
          escapeState = 3;
          charDelete();
        }
        continue;
      }
      if (escapeState === 3) {
        escapeState = 0;
        continue;
      }
      if (escapeState === 1) {
        if (character === '[') {
          escapeState = 2;
          continue;
        }
        if (echo && (character === 'b' || character === 'f')) {
          // The firmware walks the buffer as it is, counting the empty slot at the end as a character (shift_calc).
          const isWord = (char: string | undefined) => char !== undefined && /[A-Za-z0-9]/.test(char);
          const sign = character === 'b' ? -1 : 1;
          let count = 0;
          let found = false;
          for (;;) {
            const index = cursor + count * sign;
            if ((index === 0 && sign < 0) || (index === line.length && sign > 0)) break;
            if (isWord(line[index])) found = true;
            else if (found) break;
            count += 1;
          }
          move(sign * count);
        }
        escapeState = 0;
        continue;
      }
      if (character === '\x1b') {
        escapeState = 1;
        continue;
      }
      if (character === '\0' || code > 127) continue;
      if (character === '\r' || character === '\n') {
        const isNl = lastNl === null || character === lastNl;
        if (isNl) {
          lastNl = character;
          execute();
        }
        continue;
      }
      lastNl = null;
      if (character === '\x08') {
        if (echo) charBackspace();
        continue;
      }
      if (character === '\x7f') {
        if (echo) charBackspace();
        continue;
      }
      if (character === '\t') {
        if (echo) tabHandle();
        continue;
      }
      if (code >= 0x20 && code <= 0x7e) {
        charInsert(character);
        continue;
      }
      if (echo) ctrl(character);
    }
    if (output !== '') flush();
  };
  return Object.assign(outFor, { log: writeLog, line: () => line });
}
