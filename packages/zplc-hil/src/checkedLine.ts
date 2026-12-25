/**
 * A line of the shell that names an address or a value runs only when the board has it whole.
 *
 * The text shell has no checksum: a lost or changed digit of `force set 0x1000 01` is another force, and the answer is OK too. But the
 * shell echoes what it takes, before Enter. So the line is typed without Enter, its echo is compared whole, and only then Enter is sent;
 * a line that arrived damaged is cleared and typed again. ZPLC does the same in packages/zplc-ide/src/runtime/checkedCommand.ts, which
 * works on the Web Serial connection of the application: this package does not depend on it, so this is a small copy of the rule.
 */
const TRIES = 3;
const ECHO_MS_PER_CHARACTER = 2;
/** Ctrl+U: what somebody left on the line is not part of the command. */
export const CLEAR_LINE = '\x15';
/** What stands on the line never runs. With its echo off the shell takes no Ctrl+U: the letters and the open quote make it refuse it. */
const SPOIL_LINE = `${CLEAR_LINE}zzz"\r\n`;

/** The line of a shell: what the board sent since the last `clear`, and what is typed. */
export interface ShellLine {
  text(): string;
  clear(): void;
  write(typed: string): Promise<void>;
}

export interface LineTimes {
  echoMs: number;
  syncMs: number;
}

/** Whether a line names something that a damaged character changes. `zplc stop` names nothing, and must not wait for an echo. */
export const isChecked = (command: string): boolean => /[^a-z_ -]|\b(?:set|connect|load|data)\b/.test(command);

// eslint-disable-next-line no-control-regex
const plain = (line: ShellLine): string => line.text().replace(/\x1B\[[0-9;?]*[A-Za-z]/g, '');
/** The same without the breaks that the shell puts in a long line. */
const shown = (line: ShellLine): string => plain(line).replace(/[\r\n]/g, '');

async function until(ms: number, seen: () => boolean): Promise<boolean> {
  const end = Date.now() + ms;
  while (!seen()) {
    if (Date.now() > end) return false;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  return true;
}

let marks = 0;

/** Leaves an empty line and the echo on, and waits until the board says so: an echo that comes later is of what is typed later. */
async function startOver(line: ShellLine, ms: number): Promise<boolean> {
  marks += 1;
  const mark = `zz${marks}"`; // an open quote: the shell never runs it
  line.clear();
  await line.write(`${SPOIL_LINE}shell echo on\r\n${mark}\r\n`);
  return until(ms, () => shown(line).includes(mark));
}

/** Puts `command` on the line of the shell, whole and without its Enter, or throws. `synced`: no answer to an earlier line can come. */
export async function typeLine(line: ShellLine, command: string, synced: boolean, times: LineTimes): Promise<void> {
  try {
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
      if ((attempt > 0 || !synced) && !(await startOver(line, times.syncMs))) continue;
      line.clear();
      await line.write(CLEAR_LINE + command);
      if (await until(times.echoMs + command.length * ECHO_MS_PER_CHARACTER, () => shown(line).endsWith(command))) return;
      if (/(?:^|[\r\n])(?:OK|WARN|ERROR):/.test(plain(line)))
        throw new Error(`"${command}" arrived damaged, and a part of it ran: what it did is not known`);
    }
    throw new Error(`the board did not echo "${command}" whole in ${TRIES} tries: nothing was run`);
  } catch (error) {
    await line.write(SPOIL_LINE).catch(() => undefined); // what is on the line now must not wait for the Enter of the next command
    throw error;
  }
}
