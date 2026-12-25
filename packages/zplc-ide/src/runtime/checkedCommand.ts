/**
 * A command that changes the board, by the text shell. The shell has no checksum: a lost or changed digit of `force set 0x1000 01` is
 * another force, and the answer is OK too. But it echoes what it takes, one character at a time, before Enter. So the line is typed
 * without Enter, its echo is compared whole, and only then Enter is sent. Until Enter nothing runs, so a line that arrived damaged is
 * cleared and typed again. It needs nothing of the firmware: 2.0.x echoes in the same way.
 */
import { giveUpOn, type SerialConnection } from '../uploader/webserial';
import { WriteNotSentError } from './sharedByte';

const TRIES = 3;
/** For the echo of a line; a longer line has more time. */
const ECHO_MS = 1000;
const ECHO_MS_PER_CHARACTER = 2;
const SYNC_MS = 2000;
/** Ctrl+U: what somebody left on the line is not part of the command. */
const CLEAR_LINE = '\x15';
/** What stands on the line never runs. With the echo off the shell takes no Ctrl+U: the letters and the open quote make it refuse it. */
const SPOIL_LINE = `${CLEAR_LINE}zzz"\r\n`;

const write = (connection: SerialConnection, text: string) => connection.writer.write(new TextEncoder().encode(text));

/** What the board sent, without colours and cursor moves. */
// eslint-disable-next-line no-control-regex
const plain = (connection: SerialConnection) => connection._rxBuffer.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '');
/** The same without the breaks that the shell puts in a long line. */
const shown = (connection: SerialConnection) => plain(connection).replace(/[\r\n]/g, '');
const answerIn = (connection: SerialConnection) => /(?:^|[\r\n])((?:OK|WARN|ERROR):[^\r\n]*)[\r\n]/.exec(plain(connection))?.[1]?.trim();

async function until<T>(connection: SerialConnection, ms: number, read: () => T | undefined): Promise<T | undefined> {
  const end = Date.now() + ms;
  for (;;) {
    const found = read();
    if (found !== undefined) return found;
    if (connection.isConnected === false) throw new Error('Connection closed');
    if (Date.now() > end) return undefined;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

/**
 * Leaves an empty line and the echo on, and waits until the board says so: an echo that comes after this one is of what is typed after it.
 * The mark is a line with an open quote, which the shell never runs.
 */
async function startOver(connection: SerialConnection): Promise<void> {
  connection.marks = (connection.marks ?? 0) + 1;
  const mark = `zz${connection.marks}"`;
  connection._rxBuffer = '';
  await write(connection, `${SPOIL_LINE}shell echo on\r\n${mark}\r\n`);
  connection.lineUnknown = (await until(connection, SYNC_MS, () => shown(connection).includes(mark) || undefined)) === undefined;
}

/** Runs `command` and gives its first OK, WARN or ERROR line. Throws WriteNotSentError when it could not be typed whole: nothing ran. */
export async function runChecked(connection: SerialConnection, command: string, timeoutMs: number): Promise<string> {
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    if (connection.lineUnknown) await startOver(connection);
    if (connection.lineUnknown) continue;
    connection._rxBuffer = '';
    connection.lineUnknown = true;
    await write(connection, CLEAR_LINE + command);
    const whole = () => shown(connection).endsWith(command) || undefined;
    if (await until(connection, ECHO_MS + command.length * ECHO_MS_PER_CHARACTER, whole)) {
      connection._rxBuffer = ''; // the answer to an earlier line, of the Terminal, came before the echo of this one
      await write(connection, '\r\n');
      const answer = await until(connection, timeoutMs, () => answerIn(connection));
      if (answer !== undefined) {
        connection.lineUnknown = false;
        return answer;
      }
    } else if (answerIn(connection) === undefined) continue;
    // No answer to Enter, or an answer before it: a damaged character was an Enter, and the first part of the line ran. What it did is
    // not known.
    giveUpOn(connection);
    throw new Error('Command timeout');
  }
  await startOver(connection); // what is on the line now must not wait for the Enter of the next command
  throw new WriteNotSentError('garbled');
}
