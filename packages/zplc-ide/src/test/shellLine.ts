/**
 * The line of the firmware's shell, for the tests whose board is a script: it echoes what is typed before Enter, edits the line with
 * the keys of the Zephyr shell (Ctrl+U clears it, Backspace and Delete erase, Ctrl+W removes a word, ...), and refuses a line with an
 * open quote. `run` gets each whole line as the shell gives it to a command, without its quotes or escapes; what it sends is its
 * answer, with or without the echo of the line.
 */
const PROMPT_COLUMNS = 'zplc:~$ '.length;
const TERMINAL_COLUMNS = 80;

interface ParsedLine {
  args: string[];
  openQuote: string | null;
}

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

export function shellLine(send: (text: string) => void, run: (line: string) => void): (typed: string) => void {
  let line = '';
  let cursor = 0;
  let echo = true;
  let insertMode = false;
  let lastNl: string | null = null;
  let escapeState = 0;
  const history: string[] = [];
  let historyAt: number | null = null;
  let historyBackup = '';

  const outFor = (typed: string): void => {
    let output = '';
    const flush = (): void => {
      if (output !== '') {
        send(output);
        output = '';
      }
    };
    const cell = (position: number): { row: number; col: number } => ({
      row: Math.floor((position + PROMPT_COLUMNS) / TERMINAL_COLUMNS) + 1,
      col: ((position + PROMPT_COLUMNS) % TERMINAL_COLUMNS) + 1,
    });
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
        send(`${whole}\r\nnot terminated: ${parsed.openQuote}\r\n`);
        return;
      }
      if (whole === '') return;
      if (whole === 'shell echo on') {
        echo = true;
        return;
      }
      if (whole === 'shell echo off') {
        echo = false;
        return;
      }
      run(whole);
    };

    for (const character of typed) {
      const code = character.charCodeAt(0);
      if (escapeState === 1) {
        if (character === '[') {
          escapeState = 2;
        } else {
          escapeState = 0;
        }
        continue;
      }
      if (escapeState === 2) {
        escapeState = 0;
        if (!echo) continue;
        if (character === 'A') {
          ctrl('\x10');
        } else if (character === 'B') {
          // no stored forward history in the double
        } else if (character === 'C') {
          if (cursor < line.length) move(1);
        } else if (character === 'D') {
          if (cursor > 0) move(-1);
        } else if (character === 'F' || character === '4') {
          cursorEnd();
        } else if (character === 'H' || character === '1') {
          cursorHome();
        } else if (character === 'L' || character === '2') {
          insertMode = !insertMode;
        } else if (character === '3') {
          charDelete();
        }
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
      if (character === '\t') continue;
      if (code >= 0x20 && code <= 0x7e) {
        charInsert(character);
        continue;
      }
      if (echo) ctrl(character);
    }
    if (output !== '') flush();
  };
  return outFor;
}
