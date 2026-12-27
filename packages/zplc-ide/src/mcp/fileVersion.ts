/**
 * The version of a file that an agent gets with its text and names back in a write (R4-32).
 *
 * The agent sees the whole of a program, a scenario, a scene or a plant map, so their SHA-256 tells it nothing more. It does not
 * see all of zplc.json: with a plain digest it could try passwords until one fits, without asking the server. So whatever is made
 * from the bytes of zplc.json goes out keyed, always, with a key that this process makes and never writes or answers.
 */
import { createHash, createHmac, randomBytes } from 'node:crypto';

const KEY = randomBytes(32);

/** A mark that is equal for equal data in this process, and means nothing outside it. */
export const opaqueMark = (data: Uint8Array | string): string => createHmac('sha256', KEY).update(data).digest('hex');

export const fileVersion = (path: string, bytes: Uint8Array | string): string =>
  path === 'zplc.json' ? opaqueMark(bytes) : createHash('sha256').update(bytes).digest('hex');
